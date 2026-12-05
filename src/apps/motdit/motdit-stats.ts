import {
  MotditGameResult,
  MotditLang,
} from '../../../generated/prisma/enums.js';
import { MotditConstants as C } from './motdit.constants.js';

// results must be ordered by playedAt ascending
export function streaks(results: MotditGameResult[]): {
  currentStreak: number;
  bestStreak: number;
} {
  let current = 0;
  let best = 0;
  for (const result of results) {
    current = result === MotditGameResult.won ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { currentStreak: current, bestStreak: best };
}

type PlayedGame = {
  lang: MotditLang;
  wordLength: number;
  word: string;
  playedAt: Date;
};
type Cycle = { lang: MotditLang; wordLength: number; resetAt: Date };

/** Words of each combination played after its last reset; keeps the order of the games. */
export function playedWords(games: PlayedGame[], cycles: Cycle[]) {
  const key = (lang: MotditLang, wordLength: number) => `${lang}-${wordLength}`;
  const resets = new Map(
    cycles.map((c) => [key(c.lang, c.wordLength), c.resetAt]),
  );
  const played = new Map<
    string,
    { lang: MotditLang; wordLength: number; words: Set<string> }
  >();
  for (const { lang, wordLength, word, playedAt } of games) {
    const k = key(lang, wordLength);
    const resetAt = resets.get(k);
    if (resetAt && playedAt <= resetAt) continue;
    if (!played.has(k)) played.set(k, { lang, wordLength, words: new Set() });
    played.get(k)!.words.add(word);
  }
  return [...played.values()].map(({ words, ...combination }) => ({
    ...combination,
    words: [...words],
  }));
}

type StatsGame = {
  result: MotditGameResult;
  guesses: string[];
  durationSeconds: number;
  score: number;
};

// games must be ordered by playedAt ascending
export function computeStats(games: StatsGame[]) {
  const wins = games.filter((g) => g.result === MotditGameResult.won);
  const tries = Array<number>(C.MAX_TRIES).fill(0);
  for (const { guesses } of wins) tries[guesses.length - 1]++;
  const count = (result: MotditGameResult) =>
    games.filter((g) => g.result === result).length;
  const durations = wins.map((g) => g.durationSeconds);
  const scores = games.map((g) => g.score);

  return {
    played: games.length,
    won: wins.length,
    winRate: games.length
      ? Math.round((wins.length / games.length) * 100) / 100
      : 0,
    ...streaks(games.map((g) => g.result)),
    distribution: {
      tries,
      lost: count(MotditGameResult.lost),
      abandoned: count(MotditGameResult.abandoned),
    },
    averageTimeSeconds: durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null,
    bestTimeSeconds: durations.length ? Math.min(...durations) : null,
    totalScore: scores.reduce((a, b) => a + b, 0),
    bestScore: scores.length ? Math.max(...scores) : null,
  };
}
