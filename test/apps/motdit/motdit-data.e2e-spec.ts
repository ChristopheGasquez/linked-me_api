import type { PrismaService } from '../../../src/core/prisma/prisma.service.js';
import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { cleanDatabase } from '../../setup/db.js';
import { game, minutesAgo, newPlayer } from './motdit.helper.js';

const countRows = async (prisma: PrismaService, ownerId: string) => ({
  games: await prisma.motditGame.count({ where: { ownerId } }),
  cycles: await prisma.motditWordCycle.count({ where: { ownerId } }),
  resets: await prisma.motditPlayerReset.count({ where: { ownerId } }),
});

describe('Mot Dit data (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
  });

  afterAll(() => t.app.close());

  const playerWithData = async () => {
    const player = await newPlayer(t);
    await player
      .call('post', '/motdit/games', { games: [game(), game()] })
      .expect(200);
    await player
      .call('put', '/motdit/cycles/fr/6', { resetAt: minutesAgo(5) })
      .expect(200);
    return player;
  };

  describe('DELETE /motdit/data', () => {
    it('200 deletes the games and cycles of the player and notes the reset', async () => {
      const { call, userId } = await playerWithData();

      const res = await call('delete', '/motdit/data').expect(200);

      expect(res.body).toEqual({
        message: 'Game data deleted',
        code: 'motdit.data.deleted',
      });
      expect(await countRows(t.prisma, userId)).toEqual({
        games: 0,
        cycles: 0,
        resets: 1,
      });
    });

    it('another device starts over at its next sync, stats back to zero (CA-84)', async () => {
      const { call } = await playerWithData();
      const { body: before } = await call('get', '/motdit/sync').expect(200);

      await call('delete', '/motdit/data').expect(200);
      const sync = await call(
        'get',
        `/motdit/sync?since=${before.serverTime}`,
      ).expect(200);
      const stats = await call('get', '/motdit/stats').expect(200);

      expect(sync.body).toEqual({
        serverTime: expect.any(String),
        full: true,
        games: [],
        cycles: [],
        played: [],
      });
      expect(stats.body).toMatchObject({ played: 0, totalScore: 0 });
    });

    it('a second reset moves the reset date forward', async () => {
      const { call, userId } = await newPlayer(t);
      await call('delete', '/motdit/data').expect(200);
      const first = await t.prisma.motditPlayerReset.findUniqueOrThrow({
        where: { ownerId: userId },
      });

      await call('delete', '/motdit/data').expect(200);

      const second = await t.prisma.motditPlayerReset.findUniqueOrThrow({
        where: { ownerId: userId },
      });
      expect(second.resetAt.getTime()).toBeGreaterThan(first.resetAt.getTime());
    });

    it('keeps the data of the other players', async () => {
      const { call } = await playerWithData();
      const other = await playerWithData();

      await call('delete', '/motdit/data').expect(200);

      expect(await countRows(t.prisma, other.userId)).toEqual({
        games: 2,
        cycles: 1,
        resets: 0,
      });
    });

    it('stores a game played before the reset and sent after it', async () => {
      const { call, userId } = await newPlayer(t);
      await call('delete', '/motdit/data').expect(200);
      const offline = game({ playedAt: minutesAgo(60) });

      const res = await call('post', '/motdit/games', {
        games: [offline],
      }).expect(200);

      expect(res.body.accepted).toEqual([offline.id]);
      expect(await countRows(t.prisma, userId)).toMatchObject({ games: 1 });
    });
  });

  describe('account deletion', () => {
    it('deleting my account deletes all my game data, not the others', async () => {
      const me = await playerWithData();
      await me.call('delete', '/motdit/data').expect(200);
      await me.call('post', '/motdit/games', { games: [game()] }).expect(200);
      const other = await playerWithData();

      await me.call('delete', '/profiles/me').expect(200);

      expect(await countRows(t.prisma, me.userId)).toEqual({
        games: 0,
        cycles: 0,
        resets: 0,
      });
      expect(await countRows(t.prisma, other.userId)).toEqual({
        games: 2,
        cycles: 1,
        resets: 0,
      });
    });
  });
});
