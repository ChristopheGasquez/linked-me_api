import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { TestApp } from '../../setup/app.factory.js';
import { authCookie, createVerifiedUser } from '../../setup/auth.helper.js';

export type Method = 'get' | 'post' | 'put' | 'delete';

export const api =
  (t: TestApp, token: string) =>
  (method: Method, path: string, body?: object) => {
    const req = request(t.http)[method](path).set(authCookie(token));
    return body ? req.send(body) : req;
  };

export const newPlayer = async (t: TestApp) => {
  const user = await createVerifiedUser(t);
  return { ...user, call: api(t, user.accessToken) };
};

export const minutesAgo = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

// A won game: JARDIN at the 3rd try in 72 s with the first letter => 978
export const game = (overrides: Record<string, unknown> = {}) => ({
  id: randomUUID(),
  lang: 'fr',
  wordLength: 6,
  word: 'JARDIN',
  result: 'won',
  guesses: ['JUPONS', 'JAMAIS', 'JARDIN'],
  firstLetterGiven: true,
  durationSeconds: 72,
  score: 978,
  scoreVersion: 1,
  fromGuest: false,
  playedAt: minutesAgo(10),
  ...overrides,
});
