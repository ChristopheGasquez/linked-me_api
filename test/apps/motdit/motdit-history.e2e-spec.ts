import { randomUUID } from 'node:crypto';
import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { cleanDatabase } from '../../setup/db.js';
import { game, minutesAgo, newPlayer } from './motdit.helper.js';

describe('Mot Dit history (e2e)', () => {
  let t: TestApp;
  let call: Awaited<ReturnType<typeof newPlayer>>['call'];
  const oldest = game({ playedAt: minutesAgo(30) });
  const english = game({
    lang: 'en',
    wordLength: 5,
    word: 'HOUSE',
    guesses: ['HOUSE'],
    // 990 = 500 + 5 × 50 + 240
    score: 990,
    durationSeconds: 60,
    playedAt: minutesAgo(20),
  });
  const latest = game({ playedAt: minutesAgo(10) });

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
    ({ call } = await newPlayer(t));
    await call('post', '/motdit/games', {
      games: [english, latest, oldest],
    }).expect(200);
  });

  afterAll(() => t.app.close());

  describe('GET /motdit/games', () => {
    it('200 returns the games by play date, latest first', async () => {
      const res = await call('get', '/motdit/games').expect(200);

      expect(res.body).toEqual({
        data: [latest, english, oldest],
        meta: {
          page: 1,
          limit: 20,
          total: 3,
          totalPages: 1,
          sortBy: 'playedAt',
          sortOrder: 'desc',
        },
      });
    });

    it('200 paginates', async () => {
      const res = await call('get', '/motdit/games?limit=2&page=2').expect(200);

      expect(res.body.data.map((g: { id: string }) => g.id)).toEqual([
        oldest.id,
      ]);
      expect(res.body.meta).toMatchObject({ total: 3, totalPages: 2 });
    });

    it('200 sorts the oldest first with sortOrder=asc', async () => {
      const res = await call(
        'get',
        '/motdit/games?sortBy=playedAt&sortOrder=asc',
      ).expect(200);

      expect(res.body.data.map((g: { id: string }) => g.id)).toEqual([
        oldest.id,
        english.id,
        latest.id,
      ]);
    });

    it('200 filters on language and length, echoed in meta.filters', async () => {
      const res = await call(
        'get',
        '/motdit/games?lang=en&wordLength=5',
      ).expect(200);

      expect(res.body.data.map((g: { id: string }) => g.id)).toEqual([
        english.id,
      ]);
      expect(res.body.meta.filters).toEqual({ lang: 'en', wordLength: 5 });
    });

    it('200 shows every game online, past the 200 kept offline (CA-67)', async () => {
      const player = await newPlayer(t);
      await t.prisma.motditGame.createMany({
        data: Array.from({ length: 250 }, (_, i) => ({
          id: randomUUID(),
          ownerId: player.userId,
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

      const res = await player
        .call('get', '/motdit/games?limit=100&page=3')
        .expect(200);

      expect(res.body.data).toHaveLength(50);
      expect(res.body.meta).toMatchObject({ total: 250, totalPages: 3 });
    });

    it('200 never returns the games of another player', async () => {
      const other = await newPlayer(t);

      const res = await other.call('get', '/motdit/games').expect(200);

      expect(res.body.data).toEqual([]);
      expect(res.body.meta.total).toBe(0);
    });

    it.each([['sortBy=score'], ['limit=101'], ['wordLength=4'], ['lang=de']])(
      '400 validation.failed with %s',
      async (query) => {
        const res = await call('get', `/motdit/games?${query}`).expect(400);

        expect(res.body.code).toBe('validation.failed');
      },
    );
  });
});
