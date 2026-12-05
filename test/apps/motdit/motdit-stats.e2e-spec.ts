import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { cleanDatabase } from '../../setup/db.js';
import { game, minutesAgo, newPlayer } from './motdit.helper.js';

describe('Mot Dit stats (e2e)', () => {
  let t: TestApp;
  let call: Awaited<ReturnType<typeof newPlayer>>['call'];

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
    ({ call } = await newPlayer(t));
    // Sent out of order: the streaks follow playedAt (W, W, L, W, abandoned)
    await call('post', '/motdit/games', {
      games: [
        // abandoned after 2 tries
        game({
          result: 'abandoned',
          guesses: ['JUPONS', 'JAMAIS'],
          playedAt: minutesAgo(10),
        }),
        // 978 = 600 + 3 × 50 + 228
        game({ playedAt: minutesAgo(50) }),
        // 900 = 500 + 4 × 50 + 200
        game({
          lang: 'en',
          wordLength: 5,
          word: 'HOUSE',
          guesses: ['HORSE', 'HOUSE'],
          durationSeconds: 100,
          playedAt: minutesAgo(20),
        }),
        game({
          result: 'lost',
          guesses: Array(6).fill('JUPONS'),
          playedAt: minutesAgo(30),
        }),
        // 1110 = 600 + 5 × 50 + 260
        game({
          guesses: ['JARDIN'],
          durationSeconds: 40,
          playedAt: minutesAgo(40),
        }),
      ],
    }).expect(200);
  });

  afterAll(() => t.app.close());

  describe('GET /motdit/stats', () => {
    it('200 computes the stats over every language and length', async () => {
      const res = await call('get', '/motdit/stats').expect(200);

      expect(res.body).toEqual({
        filter: { lang: null, wordLength: null },
        played: 5,
        won: 3,
        winRate: 0.6,
        currentStreak: 0,
        bestStreak: 2,
        distribution: { tries: [1, 1, 1, 0, 0, 0], lost: 1, abandoned: 1 },
        averageTimeSeconds: 71,
        bestTimeSeconds: 40,
        totalScore: 2988,
        bestScore: 1110,
        computedAt: expect.any(String),
      });
    });

    it('200 filters on the language', async () => {
      const res = await call('get', '/motdit/stats?lang=fr').expect(200);

      expect(res.body).toMatchObject({
        filter: { lang: 'fr', wordLength: null },
        played: 4,
        won: 2,
        winRate: 0.5,
        currentStreak: 0,
        bestStreak: 2,
        distribution: { tries: [1, 0, 1, 0, 0, 0], lost: 1, abandoned: 1 },
        averageTimeSeconds: 56,
        totalScore: 2088,
      });
    });

    it('200 filters on the length', async () => {
      const res = await call('get', '/motdit/stats?wordLength=5').expect(200);

      expect(res.body).toMatchObject({
        filter: { lang: null, wordLength: 5 },
        played: 1,
        won: 1,
        winRate: 1,
        currentStreak: 1,
        bestStreak: 1,
        bestScore: 900,
      });
    });

    it('200 filters on both', async () => {
      const res = await call(
        'get',
        '/motdit/stats?lang=en&wordLength=6',
      ).expect(200);

      expect(res.body).toMatchObject({
        filter: { lang: 'en', wordLength: 6 },
        played: 0,
      });
    });

    it('200 returns zeros and nulls for a player without games (CA-65)', async () => {
      const other = await newPlayer(t);

      const res = await other.call('get', '/motdit/stats').expect(200);

      expect(res.body).toEqual({
        filter: { lang: null, wordLength: null },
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
        computedAt: expect.any(String),
      });
    });

    it.each([['lang=de'], ['wordLength=9'], ['wordLength=six']])(
      '400 validation.failed with %s',
      async (query) => {
        const res = await call('get', `/motdit/stats?${query}`).expect(400);

        expect(res.body.code).toBe('validation.failed');
      },
    );
  });
});
