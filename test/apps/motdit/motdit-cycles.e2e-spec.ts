import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { cleanDatabase } from '../../setup/db.js';
import { minutesAgo, newPlayer } from './motdit.helper.js';

describe('Mot Dit cycles (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
  });

  afterAll(() => t.app.close());

  describe('PUT /motdit/cycles/:lang/:wordLength', () => {
    it('200 creates the cycle of the combination (standard USER role)', async () => {
      const { call, userId } = await newPlayer(t);
      const resetAt = minutesAgo(10);

      const res = await call('put', '/motdit/cycles/fr/6', { resetAt }).expect(
        200,
      );

      expect(res.body).toEqual({ lang: 'fr', wordLength: 6, resetAt });
      expect(
        await t.prisma.motditWordCycle.findMany({ where: { ownerId: userId } }),
      ).toEqual([
        {
          ownerId: userId,
          lang: 'fr',
          wordLength: 6,
          resetAt: new Date(resetAt),
          receivedAt: expect.any(Date),
        },
      ]);
    });

    it('200 changes nothing when the same call is replayed', async () => {
      const { call } = await newPlayer(t);
      const resetAt = minutesAgo(10);
      await call('put', '/motdit/cycles/en/5', { resetAt }).expect(200);

      const res = await call('put', '/motdit/cycles/en/5', { resetAt }).expect(
        200,
      );

      expect(res.body).toEqual({ lang: 'en', wordLength: 5, resetAt });
    });

    it('200 moves the cycle forward with a later reset', async () => {
      const { call } = await newPlayer(t);
      await call('put', '/motdit/cycles/fr/8', {
        resetAt: minutesAgo(60),
      }).expect(200);
      const later = minutesAgo(5);

      const res = await call('put', '/motdit/cycles/fr/8', {
        resetAt: later,
      }).expect(200);

      expect(res.body.resetAt).toBe(later);
    });

    it('200 never moves the cycle back, and returns the date kept', async () => {
      const { call } = await newPlayer(t);
      const latest = minutesAgo(5);
      await call('put', '/motdit/cycles/fr/7', { resetAt: latest }).expect(200);

      const res = await call('put', '/motdit/cycles/fr/7', {
        resetAt: minutesAgo(60),
      }).expect(200);

      expect(res.body).toEqual({ lang: 'fr', wordLength: 7, resetAt: latest });
    });

    it('200 keeps the cycles of each player and combination apart', async () => {
      const first = await newPlayer(t);
      const second = await newPlayer(t);
      const old = minutesAgo(60);
      await first
        .call('put', '/motdit/cycles/fr/6', { resetAt: old })
        .expect(200);

      await second
        .call('put', '/motdit/cycles/fr/6', { resetAt: minutesAgo(5) })
        .expect(200);
      await first
        .call('put', '/motdit/cycles/fr/5', { resetAt: minutesAgo(5) })
        .expect(200);

      const cycle = await t.prisma.motditWordCycle.findUnique({
        where: {
          ownerId_lang_wordLength: {
            ownerId: first.userId,
            lang: 'fr',
            wordLength: 6,
          },
        },
      });
      expect(cycle?.resetAt).toEqual(new Date(old));
    });

    it.each([
      [
        'an unknown language',
        '/motdit/cycles/de/6',
        { resetAt: minutesAgo(1) },
      ],
      ['a length below 5', '/motdit/cycles/fr/4', { resetAt: minutesAgo(1) }],
      ['a length above 8', '/motdit/cycles/fr/9', { resetAt: minutesAgo(1) }],
      [
        'a length that is not a number',
        '/motdit/cycles/fr/six',
        { resetAt: minutesAgo(1) },
      ],
      ['no resetAt', '/motdit/cycles/fr/6', {}],
      [
        'a resetAt that is not a date',
        '/motdit/cycles/fr/6',
        { resetAt: 'yesterday' },
      ],
    ])('400 validation.failed for %s', async (_, path, body) => {
      const { call } = await newPlayer(t);

      const res = await call('put', path, body).expect(400);

      expect(res.body.code).toBe('validation.failed');
    });

    it('400 motdit.cycle.reset_at_in_future beyond the tolerance, and nothing is stored', async () => {
      const { call, userId } = await newPlayer(t);

      const res = await call('put', '/motdit/cycles/fr/6', {
        resetAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      }).expect(400);

      expect(res.body).toMatchObject({
        code: 'motdit.cycle.reset_at_in_future',
        message: 'Reset date is in the future',
        params: { toleranceSeconds: 300 },
      });
      expect(
        await t.prisma.motditWordCycle.count({ where: { ownerId: userId } }),
      ).toBe(0);
    });
  });
});
