import type { Prisma } from '../../../generated/prisma/client.js';

export const motditGameSelect = {
  id: true,
  lang: true,
  wordLength: true,
  word: true,
  result: true,
  guesses: true,
  firstLetterGiven: true,
  durationSeconds: true,
  score: true,
  scoreVersion: true,
  fromGuest: true,
  playedAt: true,
} satisfies Prisma.MotditGameSelect;

export const motditCycleSelect = {
  lang: true,
  wordLength: true,
  resetAt: true,
} satisfies Prisma.MotditWordCycleSelect;
