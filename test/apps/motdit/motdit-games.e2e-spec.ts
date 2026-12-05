import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { cleanDatabase } from '../../setup/db.js';
import { game, minutesAgo, newPlayer } from './motdit.helper.js';

describe('Mot Dit games (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
  });

  afterAll(() => t.app.close());

  const stored = (id: string) =>
    t.prisma.motditGame.findUnique({ where: { id } });

  describe('POST /motdit/games', () => {
    it('200 stores a game for the caller with the score recomputed (standard USER role)', async () => {
      const { call, userId } = await newPlayer(t);
      const sent = game({ score: 99999 });

      const res = await call('post', '/motdit/games', { games: [sent] }).expect(
        200,
      );

      expect(res.body).toEqual({
        accepted: [sent.id],
        duplicates: [],
        rejected: [],
      });
      expect(await stored(sent.id)).toEqual({
        id: sent.id,
        ownerId: userId,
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
        playedAt: new Date(sent.playedAt),
        receivedAt: expect.any(Date),
      });
    });

    it('200 stores 0 for a lost game and keeps fromGuest', async () => {
      const { call } = await newPlayer(t);
      const sent = game({
        result: 'lost',
        guesses: ['JUPONS', 'JAMAIS', 'JOUETS', 'JURONS', 'JETONS', 'JOYAUX'],
        score: 500,
        fromGuest: true,
      });

      await call('post', '/motdit/games', { games: [sent] }).expect(200);

      expect(await stored(sent.id)).toMatchObject({
        result: 'lost',
        score: 0,
        fromGuest: true,
      });
    });

    it('200 accepts a game without score nor fromGuest (fromGuest defaults to false)', async () => {
      const { call } = await newPlayer(t);
      const { score: _score, fromGuest: _fromGuest, ...sent } = game();

      const res = await call('post', '/motdit/games', { games: [sent] }).expect(
        200,
      );

      expect(res.body.accepted).toEqual([sent.id]);
      expect(await stored(sent.id)).toMatchObject({
        score: 978,
        fromGuest: false,
      });
    });

    it('200 ignores unknown fields', async () => {
      const { call } = await newPlayer(t);
      const sent = game({ ownerId: 'someone-else', triesUsed: 3 });

      const res = await call('post', '/motdit/games', { games: [sent] }).expect(
        200,
      );

      expect(res.body.accepted).toEqual([sent.id]);
    });

    it('200 reports a game already stored as a duplicate (idempotent upload)', async () => {
      const { call } = await newPlayer(t);
      const sent = game();
      await call('post', '/motdit/games', { games: [sent] }).expect(200);

      const res = await call('post', '/motdit/games', {
        games: [{ ...sent, durationSeconds: 5 }],
      }).expect(200);

      expect(res.body).toEqual({
        accepted: [],
        duplicates: [sent.id],
        rejected: [],
      });
      expect(await stored(sent.id)).toMatchObject({ durationSeconds: 72 });
    });

    it('200 reports an id repeated in the same request as a duplicate', async () => {
      const { call } = await newPlayer(t);
      const sent = game();

      const res = await call('post', '/motdit/games', {
        games: [sent, sent],
      }).expect(200);

      expect(res.body).toEqual({
        accepted: [sent.id],
        duplicates: [sent.id],
        rejected: [],
      });
    });

    it('200 matches ids case-insensitively and returns them lowercase', async () => {
      const { call } = await newPlayer(t);
      const sent = game();
      await call('post', '/motdit/games', { games: [sent] }).expect(200);

      const res = await call('post', '/motdit/games', {
        games: [{ ...sent, id: sent.id.toUpperCase() }],
      }).expect(200);

      expect(res.body.duplicates).toEqual([sent.id]);
    });

    it('200 rejects the id of another player’s game with motdit.game.id_conflict', async () => {
      const owner = await newPlayer(t);
      const other = await newPlayer(t);
      const sent = game();
      await owner.call('post', '/motdit/games', { games: [sent] }).expect(200);

      const res = await other
        .call('post', '/motdit/games', { games: [sent] })
        .expect(200);

      expect(res.body).toEqual({
        accepted: [],
        duplicates: [],
        rejected: [{ id: sent.id, code: 'motdit.game.id_conflict' }],
      });
      expect(await stored(sent.id)).toMatchObject({ ownerId: owner.userId });
    });

    it('200 rejects a malformed game with motdit.game.invalid and its fields', async () => {
      const { call } = await newPlayer(t);
      const sent = game({ lang: 'de', wordLength: 9, playedAt: 'yesterday' });

      const res = await call('post', '/motdit/games', { games: [sent] }).expect(
        200,
      );

      expect(res.body.rejected).toEqual([
        {
          id: sent.id,
          code: 'motdit.game.invalid',
          params: {
            fields: [
              { key: 'lang', code: 'validation.lang.isEnum' },
              { key: 'wordLength', code: 'validation.wordLength.max' },
              { key: 'playedAt', code: 'validation.playedAt.isDate' },
            ],
          },
        },
      ]);
      expect(await stored(sent.id)).toBeNull();
    });

    it('200 rejects a game without readable id with id null', async () => {
      const { call } = await newPlayer(t);
      const { id: _id, ...sent } = game();

      const res = await call('post', '/motdit/games', { games: [sent] }).expect(
        200,
      );

      expect(res.body.rejected).toEqual([
        {
          id: null,
          code: 'motdit.game.invalid',
          params: { fields: [{ key: 'id', code: 'validation.id.isUuid' }] },
        },
      ]);
    });

    it.each([
      ['motdit.game.invalid_word', { word: 'jardin' }, undefined],
      ['motdit.game.invalid_guess_count', { guesses: [] }, { min: 1, max: 6 }],
      ['motdit.game.inconsistent_result', { result: 'abandoned' }, undefined],
      [
        'motdit.game.first_letter_mismatch',
        { guesses: ['MOUTON', 'JARDIN'] },
        undefined,
      ],
      [
        'motdit.game.played_at_in_future',
        { playedAt: new Date(Date.now() + 10 * 60_000).toISOString() },
        { toleranceSeconds: 300 },
      ],
      [
        'motdit.game.unsupported_score_version',
        { scoreVersion: 2 },
        { supported: 1 },
      ],
    ])('200 rejects %s', async (code, overrides, params) => {
      const { call } = await newPlayer(t);
      const sent = game(overrides);

      const res = await call('post', '/motdit/games', { games: [sent] }).expect(
        200,
      );

      expect(res.body.rejected).toEqual([
        { id: sent.id, code, ...(params && { params }) },
      ]);
      expect(await stored(sent.id)).toBeNull();
    });

    it('200 stores the valid games of a mixed request', async () => {
      const { call } = await newPlayer(t);
      const first = game({ playedAt: minutesAgo(20) });
      const invalid = game({ word: 'JARDINS' });
      const second = game({ playedAt: minutesAgo(5) });

      const res = await call('post', '/motdit/games', {
        games: [first, invalid, second],
      }).expect(200);

      expect(res.body).toEqual({
        accepted: [first.id, second.id],
        duplicates: [],
        rejected: [{ id: invalid.id, code: 'motdit.game.invalid_word' }],
      });
    });

    it.each([
      ['games missing', {}],
      ['games empty', { games: [] }],
      [
        'more than 200 games',
        { games: Array.from({ length: 201 }, () => game()) },
      ],
      ['a game that is not an object', { games: [game(), 'JARDIN'] }],
    ])(
      '400 validation.failed with %s, and nothing is stored',
      async (_, body) => {
        const { call, userId } = await newPlayer(t);

        const res = await call('post', '/motdit/games', body).expect(400);

        expect(res.body.code).toBe('validation.failed');
        expect(
          await t.prisma.motditGame.count({ where: { ownerId: userId } }),
        ).toBe(0);
      },
    );
  });
});
