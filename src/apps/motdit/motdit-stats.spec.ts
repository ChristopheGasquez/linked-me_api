import { MotditGameResult } from '../../../generated/prisma/enums.js';
import { computeStats, playedWords, streaks } from './motdit-stats.js';

const { won, lost, abandoned } = MotditGameResult;

describe('motdit stats', () => {
  describe('streaks', () => {
    it('should count the current and best streaks (CA-64)', () => {
      expect(streaks([won, won, lost, won])).toEqual({
        currentStreak: 1,
        bestStreak: 2,
      });
    });

    it('should return zeros without any game', () => {
      expect(streaks([])).toEqual({ currentStreak: 0, bestStreak: 0 });
    });

    it('should have equal streaks when every game is won', () => {
      expect(streaks([won, won, won])).toEqual({
        currentStreak: 3,
        bestStreak: 3,
      });
    });

    it('should reset the current streak after a final abandon (CA-32)', () => {
      expect(streaks([won, won, won, abandoned])).toEqual({
        currentStreak: 0,
        bestStreak: 3,
      });
    });

    it('should break a streak on an abandon like on a loss', () => {
      expect(streaks([won, abandoned, won, won])).toEqual({
        currentStreak: 2,
        bestStreak: 2,
      });
    });
  });

  describe('playedWords', () => {
    const at = (iso: string) => new Date(iso);
    const fr6 = (word: string, playedAt: string) => ({
      lang: 'fr' as const,
      wordLength: 6,
      word,
      playedAt: at(playedAt),
    });

    it('should list every word of a combination without reset', () => {
      expect(
        playedWords(
          [
            fr6('JARDIN', '2026-12-01T10:00:00Z'),
            fr6('PLANTE', '2026-12-02T10:00:00Z'),
          ],
          [],
        ),
      ).toEqual([{ lang: 'fr', wordLength: 6, words: ['JARDIN', 'PLANTE'] }]);
    });

    it('should skip the words played before or at the reset', () => {
      const cycles = [
        {
          lang: 'fr' as const,
          wordLength: 6,
          resetAt: at('2026-12-02T10:00:00Z'),
        },
      ];
      expect(
        playedWords(
          [
            fr6('JARDIN', '2026-12-01T10:00:00Z'),
            fr6('PLANTE', '2026-12-02T10:00:00Z'),
            fr6('MOUTON', '2026-12-03T10:00:00Z'),
          ],
          cycles,
        ),
      ).toEqual([{ lang: 'fr', wordLength: 6, words: ['MOUTON'] }]);
    });

    it('should omit a combination whose words are all before its reset', () => {
      const cycles = [
        {
          lang: 'fr' as const,
          wordLength: 6,
          resetAt: at('2026-12-02T10:00:00Z'),
        },
      ];
      expect(
        playedWords([fr6('JARDIN', '2026-12-01T10:00:00Z')], cycles),
      ).toEqual([]);
    });

    it('should list a word played twice once', () => {
      expect(
        playedWords(
          [
            fr6('JARDIN', '2026-12-01T10:00:00Z'),
            fr6('JARDIN', '2026-12-02T10:00:00Z'),
          ],
          [],
        ),
      ).toEqual([{ lang: 'fr', wordLength: 6, words: ['JARDIN'] }]);
    });

    it('should apply each reset to its own combination only', () => {
      const cycles = [
        {
          lang: 'fr' as const,
          wordLength: 6,
          resetAt: at('2026-12-05T10:00:00Z'),
        },
      ];
      expect(
        playedWords(
          [
            fr6('JARDIN', '2026-12-01T10:00:00Z'),
            {
              lang: 'en',
              wordLength: 6,
              word: 'GARDEN',
              playedAt: at('2026-12-01T10:00:00Z'),
            },
            {
              lang: 'fr',
              wordLength: 5,
              word: 'POMME',
              playedAt: at('2026-12-01T10:00:00Z'),
            },
          ],
          cycles,
        ),
      ).toEqual([
        { lang: 'en', wordLength: 6, words: ['GARDEN'] },
        { lang: 'fr', wordLength: 5, words: ['POMME'] },
      ]);
    });
  });

  describe('computeStats', () => {
    const play = (
      result: MotditGameResult,
      tries: number,
      durationSeconds = 60,
      score = result === won ? 1000 : 0,
    ) => ({
      result,
      guesses: Array<string>(tries).fill('JARDIN'),
      durationSeconds,
      score,
    });

    it('should return zeros and nulls without any game (CA-65)', () => {
      expect(computeStats([])).toEqual({
        played: 0,
        won: 0,
        winRate: 0,
        currentStreak: 0,
        bestStreak: 0,
        distribution: { tries: [0, 0, 0, 0, 0, 0], lost: 0, abandoned: 0 },
        averageTimeSeconds: null,
        bestTimeSeconds: null,
        totalScore: 0,
        bestScore: null,
      });
    });

    it('should give a win rate of 0.75 for 3 wins out of 4 (CA-63)', () => {
      const stats = computeStats([
        play(won, 2),
        play(won, 3),
        play(lost, 6),
        play(won, 4),
      ]);
      expect(stats.winRate).toBe(0.75);
      expect(stats).toMatchObject({ currentStreak: 1, bestStreak: 2 });
    });

    it('should round the win rate to 2 decimals', () => {
      expect(
        computeStats([play(won, 1), play(won, 1), play(abandoned, 1)]).winRate,
      ).toBe(0.67);
    });

    it('should count wins by number of tries, losses and abandons apart', () => {
      expect(
        computeStats([
          play(won, 1),
          play(won, 3),
          play(won, 3),
          play(won, 6),
          play(lost, 6),
          play(abandoned, 2),
          play(abandoned, 5),
        ]).distribution,
      ).toEqual({ tries: [1, 0, 2, 0, 0, 1], lost: 1, abandoned: 2 });
    });

    it('should compute the times on won games only, the average rounded', () => {
      expect(
        computeStats([
          play(won, 2, 40),
          play(won, 2, 61),
          play(lost, 6, 10),
          play(abandoned, 1, 5),
        ]),
      ).toMatchObject({ averageTimeSeconds: 51, bestTimeSeconds: 40 });
    });

    it('should sum and max the scores', () => {
      expect(
        computeStats([play(won, 2, 60, 978), play(won, 1, 60, 1110)]),
      ).toMatchObject({ totalScore: 2088, bestScore: 1110 });
    });

    it('should have null times but a best score of 0 without any win', () => {
      expect(computeStats([play(lost, 6), play(abandoned, 3)])).toMatchObject({
        won: 0,
        winRate: 0,
        averageTimeSeconds: null,
        bestTimeSeconds: null,
        totalScore: 0,
        bestScore: 0,
      });
    });
  });
});
