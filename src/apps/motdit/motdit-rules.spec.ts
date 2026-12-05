import { MotditGameResult } from '../../../generated/prisma/enums.js';
import {
  computeScore,
  gameRuleError,
  type FinishedGame,
} from './motdit-rules.js';
import { MotditResponseCodes as Codes } from './motdit.response-codes.js';

const now = new Date('2026-12-05T10:00:00.000Z');
const secondsFromNow = (seconds: number) =>
  new Date(now.getTime() + seconds * 1000);

const game = (overrides: Partial<FinishedGame> = {}): FinishedGame => ({
  wordLength: 6,
  word: 'JARDIN',
  result: MotditGameResult.won,
  guesses: ['JUPONS', 'JAMAIS', 'JARDIN'],
  firstLetterGiven: true,
  durationSeconds: 72,
  scoreVersion: 1,
  playedAt: secondsFromNow(-60),
  ...overrides,
});

const SIX_MISSES = ['JUPONS', 'JAMAIS', 'JOUETS', 'JURONS', 'JETONS', 'JOYAUX'];

describe('motdit rules', () => {
  describe('computeScore', () => {
    it('should score a 5-letter win at the 3rd try in 95 s with the first letter (CA-42)', () => {
      expect(
        computeScore(
          game({
            wordLength: 5,
            word: 'MATIN',
            guesses: ['MAMAN', 'MOTIF', 'MATIN'],
            durationSeconds: 95,
          }),
        ),
      ).toBe(855);
    });

    it('should score a 7-letter win at the 5th try in 240 s without the first letter (CA-43)', () => {
      expect(
        computeScore(
          game({
            wordLength: 7,
            word: 'CHATEAU',
            guesses: ['MOUTONS', 'PLATEAU', 'GATEAUX', 'BATEAUX', 'CHATEAU'],
            firstLetterGiven: false,
            durationSeconds: 240,
          }),
        ),
      ).toBe(972);
    });

    it('should give no speed bonus beyond 300 s (CA-44)', () => {
      expect(
        computeScore(
          game({
            guesses: [...SIX_MISSES.slice(0, 5), 'JARDIN'],
            durationSeconds: 420,
          }),
        ),
      ).toBe(600);
    });

    it.each([MotditGameResult.lost, MotditGameResult.abandoned])(
      'should score 0 for a %s game (CA-45)',
      (result) => {
        expect(
          computeScore(
            game({ result, guesses: SIX_MISSES, durationSeconds: 10 }),
          ),
        ).toBe(0);
      },
    );

    it('should score the best case: 8 letters, first try, 0 s, no first letter', () => {
      expect(
        computeScore(
          game({
            wordLength: 8,
            word: 'MONTAGNE',
            guesses: ['MONTAGNE'],
            firstLetterGiven: false,
            durationSeconds: 0,
          }),
        ),
      ).toBe(1620);
    });
  });

  describe('gameRuleError', () => {
    describe('consistent games', () => {
      it.each([
        ['a win', game()],
        [
          'a loss with 6 tries',
          game({ result: MotditGameResult.lost, guesses: SIX_MISSES }),
        ],
        [
          'an abandon after 1 try',
          game({ result: MotditGameResult.abandoned, guesses: ['JUPONS'] }),
        ],
        [
          'an abandon after 5 tries',
          game({
            result: MotditGameResult.abandoned,
            guesses: SIX_MISSES.slice(0, 5),
          }),
        ],
        [
          'a game played 299 s in the future',
          game({ playedAt: secondsFromNow(299) }),
        ],
      ])('should accept %s', (_, value) => {
        expect(gameRuleError(value, now)).toBeNull();
      });
    });

    describe('invalid_word', () => {
      it.each([
        ['a lowercase word', game({ word: 'jardin' })],
        ['an accented guess', game({ guesses: ['JÉRÔME', 'JARDIN'] })],
        [
          'a word of the wrong length',
          game({ word: 'JARDINS', guesses: ['JARDINS'] }),
        ],
        ['a guess of the wrong length', game({ guesses: ['JUPON', 'JARDIN'] })],
      ])('should reject %s', (_, value) => {
        expect(gameRuleError(value, now)).toEqual({
          code: Codes.MOTDIT_GAME_INVALID_WORD,
        });
      });
    });

    describe('invalid_guess_count', () => {
      it.each([
        ['no guess', game({ guesses: [] })],
        ['7 guesses', game({ guesses: [...SIX_MISSES, 'JARDIN'] })],
      ])('should reject %s', (_, value) => {
        expect(gameRuleError(value, now)).toEqual({
          code: Codes.MOTDIT_GAME_INVALID_GUESS_COUNT,
          params: { min: 1, max: 6 },
        });
      });
    });

    describe('inconsistent_result', () => {
      it.each([
        [
          'a win whose last guess is not the word',
          game({ guesses: ['JARDIN', 'JUPONS'] }),
        ],
        [
          'a win with the word found before the end',
          game({ guesses: ['JARDIN', 'JUPONS', 'JARDIN'] }),
        ],
        [
          'a loss with 5 tries',
          game({
            result: MotditGameResult.lost,
            guesses: SIX_MISSES.slice(0, 5),
          }),
        ],
        [
          'a loss containing the word',
          game({
            result: MotditGameResult.lost,
            guesses: [...SIX_MISSES.slice(0, 5), 'JARDIN'],
          }),
        ],
        [
          'an abandon with 6 tries',
          game({ result: MotditGameResult.abandoned, guesses: SIX_MISSES }),
        ],
        [
          'an abandon containing the word',
          game({ result: MotditGameResult.abandoned, guesses: ['JARDIN'] }),
        ],
      ])('should reject %s', (_, value) => {
        expect(gameRuleError(value, now)).toEqual({
          code: Codes.MOTDIT_GAME_INCONSISTENT_RESULT,
        });
      });
    });

    describe('first_letter_mismatch', () => {
      const guesses = ['MOUTON', 'JARDIN'];

      it('should reject a guess not starting with the given first letter', () => {
        expect(gameRuleError(game({ guesses }), now)).toEqual({
          code: Codes.MOTDIT_GAME_FIRST_LETTER_MISMATCH,
        });
      });

      it('should accept the same guesses when the first letter was not given', () => {
        expect(
          gameRuleError(game({ guesses, firstLetterGiven: false }), now),
        ).toBeNull();
      });
    });

    it('should reject a game played beyond the future tolerance', () => {
      expect(
        gameRuleError(game({ playedAt: secondsFromNow(301) }), now),
      ).toEqual({
        code: Codes.MOTDIT_GAME_PLAYED_AT_IN_FUTURE,
        params: { toleranceSeconds: 300 },
      });
    });

    it('should reject an unsupported score version', () => {
      expect(gameRuleError(game({ scoreVersion: 2 }), now)).toEqual({
        code: Codes.MOTDIT_GAME_UNSUPPORTED_SCORE_VERSION,
        params: { supported: 1 },
      });
    });

    it('should return the first broken rule', () => {
      expect(
        gameRuleError(
          game({
            word: 'jardin',
            result: MotditGameResult.lost,
            scoreVersion: 2,
          }),
          now,
        ),
      ).toEqual({ code: Codes.MOTDIT_GAME_INVALID_WORD });
    });
  });
});
