import { createTestApp, type TestApp } from '../../setup/app.factory.js';
import { createVerifiedUser } from '../../setup/auth.helper.js';
import { cleanDatabase } from '../../setup/db.js';
import { UNKNOWN_ID } from '../../setup/test-id.js';
import { api, createPlanning } from './planning.helper.js';

// planning: Monday to Friday, 8:00 - 18:00
const EVENT = {
  days: [5],
  startMinute: 967, // 16:07
  endMinute: 1027, // 17:07
  title: 'Goûter chez Mamie',
};

describe('Planning events (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
  });

  afterAll(() => t.app.close());

  /** `count` events spanning Monday to Friday: 5 blocks each */
  const fillBlocks = (planningId: string, count: number) =>
    t.prisma.planningEvent.createMany({
      data: Array.from({ length: count }, () => ({
        ...EVENT,
        days: [1, 2, 3, 4, 5],
        planningId,
      })),
    });

  /** A user with one planning (default categories) */
  const setup = async (planningBody: object = {}) => {
    const user = await createVerifiedUser(t);
    const planning = await createPlanning(t, user.accessToken, planningBody);
    const call = api(t, user.accessToken);
    const events = `/plannings/${planning.id}/events`;
    return { user, planning, call, events };
  };

  // ─────────────────────────────────────────────────────────────
  // POST /plannings/:id/events
  // ─────────────────────────────────────────────────────────────
  describe('POST /plannings/:id/events', () => {
    it('201 creates a minute-precise event without category ("Non défini")', async () => {
      const { call, events } = await setup();

      const res = await call('post', events, EVENT).expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        ...EVENT,
        categoryId: null,
        location: null,
        description: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it('201 creates an event with a category of the planning, location and description', async () => {
      const { call, events, planning } = await setup();

      const res = await call('post', events, {
        ...EVENT,
        categoryId: planning.categories[1].id,
        location: '  Gymnase ',
        description: 'Prévoir le kimono',
      }).expect(201);

      expect(res.body).toMatchObject({
        categoryId: planning.categories[1].id,
        location: 'Gymnase',
        description: 'Prévoir le kimono',
      });
    });

    it('201 allows overlapping events', async () => {
      const { call, events } = await setup();

      await call('post', events, EVENT).expect(201);
      await call('post', events, { ...EVENT, title: 'Judo' }).expect(201);
    });

    it('201 accepts a day of a sequence wrapping past Sunday', async () => {
      const { call, events } = await setup({ firstDay: 6, dayCount: 3 });

      await call('post', events, { ...EVENT, days: [1] }).expect(201);
    });

    it('201 creates a series, its days returned in ISO order', async () => {
      const { call, events } = await setup();

      const res = await call('post', events, {
        ...EVENT,
        days: [5, 1, 3],
      }).expect(201);

      expect(res.body.days).toEqual([1, 3, 5]);
      const stored = await t.prisma.planningEvent.findUniqueOrThrow({
        where: { id: res.body.id },
      });
      expect(stored.days).toEqual([1, 3, 5]);
      expect(res.body).not.toHaveProperty('day');
    });

    it('400 planning.event.outside_days with the first day outside the planning', async () => {
      const { call, events } = await setup();

      const res = await call('post', events, {
        ...EVENT,
        days: [1, 6, 7],
      }).expect(400);

      expect(res.body).toMatchObject({
        code: 'planning.event.outside_days',
        params: { day: 6 },
      });
    });

    it.each([
      [
        'end equal to start',
        { endMinute: 967 },
        'planning.event.invalid_time_range',
      ],
      [
        'end before start',
        { endMinute: 480 },
        'planning.event.invalid_time_range',
      ],
      [
        'day outside the planning',
        { days: [6] },
        'planning.event.outside_days',
      ],
      [
        'start before the range',
        { startMinute: 470 },
        'planning.event.out_of_range',
      ],
      [
        'end after the range',
        { endMinute: 1110 },
        'planning.event.out_of_range',
      ],
    ])('400 for %s', async (_label, override, code) => {
      const { call, events } = await setup();

      const res = await call('post', events, { ...EVENT, ...override }).expect(
        400,
      );

      expect(res.body.code).toBe(code);
    });

    it('400 planning.category.not_in_planning for a category of another planning', async () => {
      const { call, events, user } = await setup();
      const other = await createPlanning(t, user.accessToken);

      const res = await call('post', events, {
        ...EVENT,
        categoryId: other.categories[0].id,
      }).expect(400);

      expect(res.body.code).toBe('planning.category.not_in_planning');
    });

    it.each([
      [
        'a blank title',
        { title: '   ' },
        'title',
        'validation.title.isNotEmpty',
      ],
      [
        'a too long title',
        { title: 'x'.repeat(101) },
        'title',
        'validation.title.maxLength',
      ],
      ['day 8', { days: [1, 8] }, 'days', 'validation.days.max'],
      ['day 0', { days: [0] }, 'days', 'validation.days.min'],
      ['no day', { days: [] }, 'days', 'validation.days.arrayMinSize'],
      [
        'a duplicate day',
        { days: [1, 3, 1] },
        'days',
        'validation.days.arrayUnique',
      ],
      ['a non-integer day', { days: [1.5] }, 'days', 'validation.days.isInt'],
      ['days not an array', { days: 1 }, 'days', 'validation.days.isArray'],
      [
        'endMinute 1441',
        { endMinute: 1441 },
        'endMinute',
        'validation.endMinute.max',
      ],
      [
        'a too long description',
        { description: 'x'.repeat(2001) },
        'description',
        'validation.description.maxLength',
      ],
      [
        'an invalid categoryId',
        { categoryId: 'abc' },
        'categoryId',
        'validation.categoryId.isUuid',
      ],
    ])('400 validation.failed for %s', async (_label, override, key, code) => {
      const { call, events } = await setup();

      const res = await call('post', events, { ...EVENT, ...override }).expect(
        400,
      );

      expect(res.body.code).toBe('validation.failed');
      expect(res.body.params.fields).toContainEqual({ key, code });
    });

    it('400 validation.failed for the former day field without days', async () => {
      const { call, events } = await setup();
      const { days: _days, ...withoutDays } = EVENT;

      const res = await call('post', events, { ...withoutDays, day: 5 }).expect(
        400,
      );

      expect(res.body.code).toBe('validation.failed');
      expect(res.body.params.fields).toEqual([
        { key: 'days', code: expect.any(String) },
      ]);
    });

    it("404 planning.not_found on another user's planning", async () => {
      const { events } = await setup();
      const intruder = await createVerifiedUser(t);

      const res = await api(t, intruder.accessToken)(
        'post',
        events,
        EVENT,
      ).expect(404);

      expect(res.body.code).toBe('planning.not_found');
    });

    it('409 planning.limit.events beyond 250 blocks (sum of the days)', async () => {
      const { call, events, planning } = await setup();
      await fillBlocks(planning.id, 50);

      const res = await call('post', events, EVENT).expect(409);

      expect(res.body).toMatchObject({
        code: 'planning.limit.events',
        params: { max: 250 },
      });
    });

    it('409 planning.limit.events when a series would exceed 250 blocks, 201 for a single day', async () => {
      const { call, events, planning } = await setup();
      await fillBlocks(planning.id, 49);
      await call('post', events, { ...EVENT, days: [1, 2, 3, 4] }).expect(201);

      await call('post', events, { ...EVENT, days: [1, 2] }).expect(409);
      await call('post', events, EVENT).expect(201);
    });
  });

  // ─────────────────────────────────────────────────────────────
  // PATCH /plannings/:id/events/:eventId
  // ─────────────────────────────────────────────────────────────
  describe('PATCH /plannings/:id/events/:eventId', () => {
    const withEvent = async () => {
      const ctx = await setup();
      const created = await ctx.call('post', ctx.events, {
        ...EVENT,
        categoryId: ctx.planning.categories[0].id,
        location: 'Chez Mamie',
      });
      return { ...ctx, event: `${ctx.events}/${created.body.id}` };
    };

    it('200 moves the event (day and times), keeping its other properties', async () => {
      const { call, event, planning } = await withEvent();

      const res = await call('patch', event, {
        days: [4],
        startMinute: 982,
        endMinute: 1042,
      }).expect(200);

      expect(res.body).toMatchObject({
        days: [4],
        startMinute: 982,
        endMinute: 1042,
        title: EVENT.title,
        categoryId: planning.categories[0].id,
        location: 'Chez Mamie',
      });
    });

    it('200 updates the end alone, to the minute, keeping the days', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { endMinute: 1078 }).expect(200);

      expect(res.body).toMatchObject({
        days: [5],
        startMinute: 967,
        endMinute: 1078,
      });
    });

    it('200 replaces the whole list of days, in ISO order', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { days: [3, 1, 5] }).expect(200);
      expect(res.body.days).toEqual([1, 3, 5]);

      // "Delete this day" of a series
      const removed = await call('patch', event, { days: [1, 5] }).expect(200);
      expect(removed.body.days).toEqual([1, 5]);
    });

    it('200 ignores the former day field', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { day: 3 }).expect(200);

      expect(res.body.days).toEqual([5]);
      expect(res.body).not.toHaveProperty('day');
    });

    it.each([
      ['an empty list', [], 'validation.days.arrayMinSize'],
      ['null', null, 'validation.days.isArray'],
    ])(
      '400 validation.failed for days set to %s',
      async (_label, days, code) => {
        const { call, event } = await withEvent();

        const res = await call('patch', event, { days }).expect(400);

        expect(res.body.code).toBe('validation.failed');
        expect(res.body.params.fields).toContainEqual({ key: 'days', code });
      },
    );

    it('409 planning.limit.events when adding days beyond 250 blocks, 200 up to the limit and when removing days', async () => {
      const { call, events, event, planning } = await withEvent(); // 1 block
      await fillBlocks(planning.id, 49); // 246 blocks
      await call('post', events, { ...EVENT, days: [1, 2, 3] }).expect(201); // 249

      await call('patch', event, { days: [4, 5] }).expect(200); // 250
      const res = await call('patch', event, { days: [3, 4, 5] }).expect(409);
      expect(res.body).toMatchObject({
        code: 'planning.limit.events',
        params: { max: 250 },
      });

      await call('patch', event, { days: [5] }).expect(200);
      await call('patch', event, { title: 'Renamed' }).expect(200);
    });

    it('400 planning.event.invalid_time_range when the new start is after the current end', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { startMinute: 1050 }).expect(400);

      expect(res.body.code).toBe('planning.event.invalid_time_range');
    });

    it('400 planning.event.out_of_range when moved past the range end', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { endMinute: 1110 }).expect(400);

      expect(res.body.code).toBe('planning.event.out_of_range');
    });

    it('400 planning.event.outside_days when moved to a day outside the planning', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { days: [5, 7] }).expect(400);

      expect(res.body).toMatchObject({
        code: 'planning.event.outside_days',
        params: { day: 7 },
      });
    });

    it('400 planning.category.not_in_planning for a category of another planning', async () => {
      const { call, event, user } = await withEvent();
      const other = await createPlanning(t, user.accessToken);

      const res = await call('patch', event, {
        categoryId: other.categories[0].id,
      }).expect(400);

      expect(res.body.code).toBe('planning.category.not_in_planning');
    });

    it('400 validation.failed when a required field is set to null', async () => {
      const { call, event } = await withEvent();

      const res = await call('patch', event, { title: null }).expect(400);

      expect(res.body.code).toBe('validation.failed');
      expect(res.body.params.fields[0].key).toBe('title');
    });

    it('404 planning.event.not_found for an event of another planning', async () => {
      const { call, event, user } = await withEvent();
      const other = await createPlanning(t, user.accessToken);
      const eventId = event.split('/').pop();

      const res = await call(
        'patch',
        `/plannings/${other.id}/events/${eventId}`,
        { title: 'Moved' },
      ).expect(404);

      expect(res.body.code).toBe('planning.event.not_found');
    });

    it("404 planning.not_found on another user's planning", async () => {
      const { event } = await withEvent();
      const intruder = await createVerifiedUser(t);

      const res = await api(t, intruder.accessToken)('patch', event, {
        title: 'Hacked',
      }).expect(404);

      expect(res.body.code).toBe('planning.not_found');
    });
  });

  // ─────────────────────────────────────────────────────────────
  // POST /plannings/:id/events/:eventId/detach
  // ─────────────────────────────────────────────────────────────
  describe('POST /plannings/:id/events/:eventId/detach', () => {
    const JUDO = {
      days: [3],
      startMinute: 840,
      endMinute: 900,
      title: 'Judo',
    };

    /** A series Monday, Wednesday, Friday */
    const withSeries = async () => {
      const ctx = await setup();
      const created = await ctx.call('post', ctx.events, {
        ...EVENT,
        days: [1, 3, 5],
        categoryId: ctx.planning.categories[0].id,
        location: 'Chez Mamie',
      });
      const series = `${ctx.events}/${created.body.id}`;
      return { ...ctx, seriesId: created.body.id, detach: `${series}/detach` };
    };

    const eventsOf = async (planningId: string) =>
      t.prisma.planningEvent.findMany({
        where: { planningId },
        orderBy: { id: 'asc' },
      });

    it('201 removes the day from the series and creates the new event', async () => {
      const { call, detach, seriesId, planning } = await withSeries();

      const res = await call('post', detach, {
        day: 3,
        event: { ...JUDO, categoryId: planning.categories[1].id },
      }).expect(201);

      expect(res.body.series).toMatchObject({
        id: seriesId,
        days: [1, 5],
        startMinute: EVENT.startMinute,
        title: EVENT.title,
        categoryId: planning.categories[0].id,
        location: 'Chez Mamie',
      });
      expect(res.body.event).toEqual({
        id: expect.any(String),
        ...JUDO,
        categoryId: planning.categories[1].id,
        location: null,
        description: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(await eventsOf(planning.id)).toHaveLength(2);
    });

    it('201 detaches to another day (drag and drop), even one still in the series', async () => {
      const { call, detach } = await withSeries();

      const res = await call('post', detach, {
        day: 3,
        event: { ...JUDO, days: [5] },
      }).expect(201);

      expect(res.body.series.days).toEqual([1, 5]);
      expect(res.body.event.days).toEqual([5]);
    });

    it('201 for concurrent detaches of the same series: no day is lost or restored', async () => {
      const { call, detach, seriesId, planning } = await withSeries();

      await Promise.all([
        call('post', detach, { day: 3, event: JUDO }).expect(201),
        call('post', detach, {
          day: 5,
          event: { ...JUDO, days: [5] },
        }).expect(201),
      ]);

      const stored = await eventsOf(planning.id);
      expect(stored).toHaveLength(3);
      expect(stored.find((e) => e.id === seriesId)?.days).toEqual([1]);
    });

    it('400 planning.event.day_not_in_series, and nothing changes', async () => {
      const { call, detach, planning } = await withSeries();

      const res = await call('post', detach, { day: 2, event: JUDO }).expect(
        400,
      );

      expect(res.body.code).toBe('planning.event.day_not_in_series');
      const stored = await eventsOf(planning.id);
      expect(stored).toHaveLength(1);
      expect(stored[0].days).toEqual([1, 3, 5]);
    });

    it('400 planning.event.not_a_series for an event of a single day', async () => {
      const { call, events } = await setup();
      const created = await call('post', events, EVENT).expect(201);

      const res = await call('post', `${events}/${created.body.id}/detach`, {
        day: 5,
        event: JUDO,
      }).expect(400);

      expect(res.body.code).toBe('planning.event.not_a_series');
    });

    it.each([
      [
        'an end not after the start',
        { endMinute: 840 },
        'planning.event.invalid_time_range',
      ],
      [
        'a day outside the planning',
        { days: [6] },
        'planning.event.outside_days',
      ],
      ['outside the range', { endMinute: 1100 }, 'planning.event.out_of_range'],
    ])(
      '400 for a new event with %s, and nothing changes',
      async (_label, override, code) => {
        const { call, detach, planning } = await withSeries();

        const res = await call('post', detach, {
          day: 3,
          event: { ...JUDO, ...override },
        }).expect(400);

        expect(res.body.code).toBe(code);
        const stored = await eventsOf(planning.id);
        expect(stored).toHaveLength(1);
        expect(stored[0].days).toEqual([1, 3, 5]);
      },
    );

    it('400 planning.category.not_in_planning for a category of another planning, and nothing changes', async () => {
      const { call, detach, user, planning } = await withSeries();
      const other = await createPlanning(t, user.accessToken);

      const res = await call('post', detach, {
        day: 3,
        event: { ...JUDO, categoryId: other.categories[0].id },
      }).expect(400);

      expect(res.body.code).toBe('planning.category.not_in_planning');
      expect((await eventsOf(planning.id))[0].days).toEqual([1, 3, 5]);
    });

    it.each([
      [
        'a blank title',
        { day: 3, event: { ...JUDO, title: ' ' } },
        'event.title',
      ],
      [
        'no day in the event',
        { day: 3, event: { ...JUDO, days: [] } },
        'event.days',
      ],
      ['no event', { day: 3 }, 'event'],
      ['day 8', { day: 8, event: JUDO }, 'day'],
    ])('400 validation.failed for %s', async (_label, body, key) => {
      const { call, detach } = await withSeries();

      const res = await call('post', detach, body).expect(400);

      expect(res.body.code).toBe('validation.failed');
      expect(res.body.params.fields).toContainEqual({
        key,
        code: expect.any(String),
      });
    });

    it('409 planning.limit.events when the new event adds blocks beyond 250, 201 for a single day', async () => {
      const { call, detach, planning } = await withSeries(); // 3 blocks
      await fillBlocks(planning.id, 49); // 248 blocks
      await call('post', `/plannings/${planning.id}/events`, {
        ...EVENT,
        days: [1, 2],
      }).expect(201); // 250

      const res = await call('post', detach, {
        day: 3,
        event: { ...JUDO, days: [3, 4] },
      }).expect(409);
      expect(res.body).toMatchObject({
        code: 'planning.limit.events',
        params: { max: 250 },
      });

      await call('post', detach, { day: 3, event: JUDO }).expect(201);
    });

    it('404 planning.event.not_found for an event of another planning', async () => {
      const { call, seriesId, user } = await withSeries();
      const other = await createPlanning(t, user.accessToken);

      const res = await call(
        'post',
        `/plannings/${other.id}/events/${seriesId}/detach`,
        { day: 3, event: JUDO },
      ).expect(404);

      expect(res.body.code).toBe('planning.event.not_found');
    });

    it("404 planning.not_found on another user's planning, and nothing changes", async () => {
      const { detach, planning } = await withSeries();
      const intruder = await createVerifiedUser(t);

      const res = await api(t, intruder.accessToken)('post', detach, {
        day: 3,
        event: JUDO,
      }).expect(404);

      expect(res.body.code).toBe('planning.not_found');
      expect((await eventsOf(planning.id))[0].days).toEqual([1, 3, 5]);
    });
  });

  // ─────────────────────────────────────────────────────────────
  // DELETE /plannings/:id/events/:eventId
  // ─────────────────────────────────────────────────────────────
  describe('DELETE /plannings/:id/events/:eventId', () => {
    it('200 deletes the event, then 404 planning.event.not_found', async () => {
      const { call, events } = await setup();
      const created = await call('post', events, EVENT).expect(201);
      const event = `${events}/${created.body.id}`;

      const res = await call('delete', event).expect(200);

      expect(res.body).toEqual({
        message: 'Event deleted',
        code: 'planning.event.deleted',
      });
      const again = await call('delete', event).expect(404);
      expect(again.body.code).toBe('planning.event.not_found');
    });

    it("404 planning.not_found on another user's planning, and the event still exists", async () => {
      const { call, events, planning } = await setup();
      const created = await call('post', events, EVENT).expect(201);
      const intruder = await createVerifiedUser(t);

      await api(t, intruder.accessToken)(
        'delete',
        `${events}/${created.body.id}`,
      ).expect(404);

      const res = await call('get', `/plannings/${planning.id}`).expect(200);
      expect(res.body.events).toHaveLength(1);
    });
  });

  // ─────────────────────────────────────────────────────────────
  // DELETE /plannings/:id/events (clear)
  // ─────────────────────────────────────────────────────────────
  describe('DELETE /plannings/:id/events', () => {
    it('200 deletes every event and keeps the planning structure', async () => {
      const { call, events, planning } = await setup({
        events: [
          { ...EVENT, categoryIndex: 0 },
          { ...EVENT, days: [1, 2] },
        ],
      });

      const res = await call('delete', events).expect(200);

      expect(res.body).toEqual({
        message: 'Planning cleared',
        code: 'planning.cleared',
        params: { count: 2 },
      });
      const after = await call('get', `/plannings/${planning.id}`).expect(200);
      expect(after.body).toMatchObject({
        name: 'Planning Lucas',
        firstDay: 1,
        dayCount: 5,
        events: [],
      });
      expect(after.body.categories).toHaveLength(5);
    });

    it("404 planning.not_found on another user's planning", async () => {
      const { events } = await setup();
      const intruder = await createVerifiedUser(t);

      const res = await api(t, intruder.accessToken)('delete', events).expect(
        404,
      );

      expect(res.body.code).toBe('planning.not_found');
    });

    it('404 planning.not_found for an unknown planning', async () => {
      const { call } = await setup();

      await call('delete', `/plannings/${UNKNOWN_ID}/events`).expect(404);
    });
  });
});
