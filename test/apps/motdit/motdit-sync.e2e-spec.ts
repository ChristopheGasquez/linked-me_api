import { randomUUID } from 'node:crypto';
import { MotditConstants as C } from '../../../src/apps/motdit/motdit.constants.js';
import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { cleanDatabase } from '../../setup/db.js';
import { game, minutesAgo, newPlayer } from './motdit.helper.js';

describe('Mot Dit sync (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
  });

  afterAll(() => t.app.close());

  // Pretends everything the player sent so far reached the server an hour ago
  const receivedAnHourAgo = async (ownerId: string) => {
    const receivedAt = new Date(minutesAgo(60));
    await t.prisma.motditGame.updateMany({
      where: { ownerId },
      data: { receivedAt },
    });
    await t.prisma.motditWordCycle.updateMany({
      where: { ownerId },
      data: { receivedAt },
    });
  };

  const insertGames = (ownerId: string, count: number) =>
    t.prisma.motditGame.createMany({
      data: Array.from({ length: count }, (_, i) => ({
        id: randomUUID(),
        ownerId,
        lang: 'fr' as const,
        wordLength: 6,
        word: 'JARDIN',
        result: 'won' as const,
        guesses: ['JARDIN'],
        firstLetterGiven: true,
        durationSeconds: 60,
        score: 1090,
        scoreVersion: 1,
        playedAt: new Date(minutesAgo(1000 - i)),
      })),
    });

  describe('GET /motdit/sync without since', () => {
    it('200 returns the full state of the player', async () => {
      const { call } = await newPlayer(t);
      const old = game({ playedAt: minutesAgo(20) });
      const recent = game({
        word: 'PLANTE',
        guesses: ['PLANTE'],
        playedAt: minutesAgo(5),
      });
      const english = game({
        lang: 'en',
        wordLength: 5,
        word: 'HOUSE',
        guesses: ['HOUSE'],
        playedAt: minutesAgo(10),
      });
      await call('post', '/motdit/games', {
        games: [old, recent, english],
      }).expect(200);
      const resetAt = minutesAgo(15);
      await call('put', '/motdit/cycles/fr/6', { resetAt }).expect(200);

      const before = Date.now();
      const res = await call('get', '/motdit/sync').expect(200);

      const serverTime = new Date(res.body.serverTime).getTime();
      const overlap = C.SYNC_OVERLAP_SECONDS * 1000;
      expect(serverTime).toBeGreaterThanOrEqual(before - overlap - 1000);
      expect(serverTime).toBeLessThanOrEqual(Date.now() - overlap);
      expect(res.body.full).toBe(true);
      expect(res.body.games.map((g: { id: string }) => g.id)).toEqual([
        recent.id,
        english.id,
        old.id,
      ]);
      expect(res.body.games[2]).toEqual(old);
      expect(res.body.cycles).toEqual([{ lang: 'fr', wordLength: 6, resetAt }]);
      // languages come in the order of the MotditLang enum
      expect(res.body.played).toEqual([
        { lang: 'fr', wordLength: 6, words: ['PLANTE'] },
        { lang: 'en', wordLength: 5, words: ['HOUSE'] },
      ]);
    });

    it('200 returns empty lists for a player without data', async () => {
      const { call } = await newPlayer(t);

      const res = await call('get', '/motdit/sync').expect(200);

      expect(res.body).toEqual({
        serverTime: expect.any(String),
        full: true,
        games: [],
        cycles: [],
        played: [],
      });
    });

    it('200 returns the latest 200 games by play date', async () => {
      const { call, userId } = await newPlayer(t);
      await insertGames(userId, C.SYNC_GAMES_MAX + 1);

      const res = await call('get', '/motdit/sync').expect(200);

      const latest = await t.prisma.motditGame.findMany({
        where: { ownerId: userId },
        orderBy: { playedAt: 'desc' },
        take: C.SYNC_GAMES_MAX,
        select: { id: true },
      });
      expect(res.body.games.map((g: { id: string }) => g.id)).toEqual(
        latest.map((g) => g.id),
      );
    });

    it('200 never returns the data of another player', async () => {
      const other = await newPlayer(t);
      await other
        .call('post', '/motdit/games', { games: [game()] })
        .expect(200);
      await other
        .call('put', '/motdit/cycles/fr/6', { resetAt: minutesAgo(5) })
        .expect(200);
      const { call } = await newPlayer(t);

      const res = await call('get', '/motdit/sync').expect(200);

      expect(res.body.games).toEqual([]);
      expect(res.body.cycles).toEqual([]);
    });
  });

  describe('GET /motdit/sync?since=', () => {
    it('200 returns only what reached the server since then', async () => {
      const { call, userId } = await newPlayer(t);
      await call('post', '/motdit/games', { games: [game()] }).expect(200);
      await call('put', '/motdit/cycles/fr/6', {
        resetAt: minutesAgo(90),
      }).expect(200);
      await receivedAnHourAgo(userId);
      // played long ago, sent late by an offline device
      const late = game({ playedAt: minutesAgo(3 * 24 * 60) });
      await call('post', '/motdit/games', { games: [late] }).expect(200);
      const lateReset = minutesAgo(120);
      await call('put', '/motdit/cycles/en/5', { resetAt: lateReset }).expect(
        200,
      );

      const res = await call(
        'get',
        `/motdit/sync?since=${minutesAgo(30)}`,
      ).expect(200);

      expect(res.body).toEqual({
        serverTime: expect.any(String),
        full: false,
        games: [late],
        cycles: [{ lang: 'en', wordLength: 5, resetAt: lateReset }],
      });
    });

    it('200 skips a cycle that an older reset did not move', async () => {
      const { call, userId } = await newPlayer(t);
      await call('put', '/motdit/cycles/fr/7', {
        resetAt: minutesAgo(10),
      }).expect(200);
      await receivedAnHourAgo(userId);
      await call('put', '/motdit/cycles/fr/7', {
        resetAt: minutesAgo(100),
      }).expect(200);

      const res = await call(
        'get',
        `/motdit/sync?since=${minutesAgo(30)}`,
      ).expect(200);

      expect(res.body.cycles).toEqual([]);
    });

    it('200 returns the full state when the player reset their data since then', async () => {
      const { call, userId } = await newPlayer(t);
      await call('post', '/motdit/games', { games: [game()] }).expect(200);
      await receivedAnHourAgo(userId);
      await t.prisma.motditPlayerReset.create({
        data: { ownerId: userId, resetAt: new Date(minutesAgo(10)) },
      });

      const res = await call(
        'get',
        `/motdit/sync?since=${minutesAgo(30)}`,
      ).expect(200);

      expect(res.body.full).toBe(true);
      expect(res.body.games).toHaveLength(1);
      expect(res.body.played).toEqual([
        { lang: 'fr', wordLength: 6, words: ['JARDIN'] },
      ]);
    });

    it('200 returns changes only when the reset is older than since', async () => {
      const { call, userId } = await newPlayer(t);
      await t.prisma.motditPlayerReset.create({
        data: { ownerId: userId, resetAt: new Date(minutesAgo(60)) },
      });

      const res = await call(
        'get',
        `/motdit/sync?since=${minutesAgo(30)}`,
      ).expect(200);

      expect(res.body.full).toBe(false);
    });

    it('200 returns the full state past 200 games received since then', async () => {
      const { call, userId } = await newPlayer(t);
      const since = minutesAgo(30);
      await insertGames(userId, C.SYNC_GAMES_MAX);

      const atLimit = await call('get', `/motdit/sync?since=${since}`).expect(
        200,
      );
      await insertGames(userId, 1);
      const pastLimit = await call('get', `/motdit/sync?since=${since}`).expect(
        200,
      );

      expect(atLimit.body.full).toBe(false);
      expect(atLimit.body.games).toHaveLength(C.SYNC_GAMES_MAX);
      expect(pastLimit.body.full).toBe(true);
      expect(pastLimit.body.games).toHaveLength(C.SYNC_GAMES_MAX);
      expect(pastLimit.body.played).toEqual([
        { lang: 'fr', wordLength: 6, words: ['JARDIN'] },
      ]);
    });

    it('400 validation.failed when since is not a date', async () => {
      const { call } = await newPlayer(t);

      const res = await call('get', '/motdit/sync?since=yesterday').expect(400);

      expect(res.body.code).toBe('validation.failed');
      expect(res.body.params.fields).toEqual([
        expect.objectContaining({ key: 'since' }),
      ]);
    });
  });
});
