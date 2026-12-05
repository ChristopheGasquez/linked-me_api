import { MotditGameResult } from '../../../generated/prisma/enums.js';
import { MotditConstants as C } from './motdit.constants.js';
import { MotditResponseCodes as Codes } from './motdit.response-codes.js';

export type RuleError = { code: string; params?: object };

export type FinishedGame = {
  wordLength: number;
  word: string;
  result: MotditGameResult;
  guesses: string[];
  firstLetterGiven: boolean;
  durationSeconds: number;
  scoreVersion: number;
  playedAt: Date;
};

const isWordOfLength = (word: string, length: number) =>
  word.length === length && /^[A-Z]+$/.test(word);

export const isInFuture = (date: Date, now: Date) =>
  date.getTime() > now.getTime() + C.FUTURE_TOLERANCE_SECONDS * 1000;

// indexOf finds the first match: a win needs the word as last guess only
function isResultConsistent({ word, result, guesses }: FinishedGame): boolean {
  const foundAt = guesses.indexOf(word);
  switch (result) {
    case MotditGameResult.won:
      return foundAt === guesses.length - 1;
    case MotditGameResult.lost:
      return foundAt === -1 && guesses.length === C.MAX_TRIES;
    case MotditGameResult.abandoned:
      return foundAt === -1 && guesses.length < C.MAX_TRIES;
  }
}

// First broken rule, null when the game is consistent. Field types and ranges
// are checked beforehand by class-validator
export function gameRuleError(game: FinishedGame, now: Date): RuleError | null {
  const { word, wordLength, guesses } = game;
  if (![word, ...guesses].every((w) => isWordOfLength(w, wordLength))) {
    return { code: Codes.MOTDIT_GAME_INVALID_WORD };
  }
  if (guesses.length < 1 || guesses.length > C.MAX_TRIES) {
    return {
      code: Codes.MOTDIT_GAME_INVALID_GUESS_COUNT,
      params: { min: 1, max: C.MAX_TRIES },
    };
  }
  if (!isResultConsistent(game)) {
    return { code: Codes.MOTDIT_GAME_INCONSISTENT_RESULT };
  }
  if (game.firstLetterGiven && guesses.some((g) => g[0] !== word[0])) {
    return { code: Codes.MOTDIT_GAME_FIRST_LETTER_MISMATCH };
  }
  if (isInFuture(game.playedAt, now)) {
    return {
      code: Codes.MOTDIT_GAME_PLAYED_AT_IN_FUTURE,
      params: { toleranceSeconds: C.FUTURE_TOLERANCE_SECONDS },
    };
  }
  if (game.scoreVersion !== C.SCORE_VERSION) {
    return {
      code: Codes.MOTDIT_GAME_UNSUPPORTED_SCORE_VERSION,
      params: { supported: C.SCORE_VERSION },
    };
  }
  return null;
}

// Score version 1; the client sends its own, the server keeps this one
export function computeScore(game: FinishedGame): number {
  if (game.result !== MotditGameResult.won) return 0;
  const remainingTries = C.MAX_TRIES - game.guesses.length;
  const speedBonus = Math.max(
    0,
    C.SCORE_SPEED_BONUS_SECONDS - game.durationSeconds,
  );
  const multiplier = game.firstLetterGiven
    ? 1
    : C.SCORE_NO_FIRST_LETTER_MULTIPLIER;
  return Math.round(
    (C.SCORE_POINTS_PER_LETTER * game.wordLength +
      C.SCORE_POINTS_PER_REMAINING_TRY * remainingTries +
      speedBonus) *
      multiplier,
  );
}
