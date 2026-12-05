import request from 'supertest';
import { ResponseCodes } from '../src/common/constants/response-codes.js';
import { Permissions } from '../src/core/auth/permissions.constants.js';
import { PlanningConstants } from '../src/apps/planning/planning.constants.js';
import { MotditConstants } from '../src/apps/motdit/motdit.constants.js';
import { AuditAction } from '../src/core/audit/audit-actions.constants.js';
import { createTestApp, type TestApp } from './setup/app.factory.js';

type OpenApiDoc = {
  paths: Record<string, Record<string, { description?: string }>>;
  tags?: { name: string; description?: string }[];
  components?: { schemas?: Record<string, any> };
};

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

/** "/admin/roles/{id}" and "/admin/roles/:id" → "/admin/roles/:param" */
const pattern = (path: string) =>
  path.replace(/\/(\{[^}]+\}|:[^/]+)/g, '/:param');

/** "GET /admin/roles/:param" for every operation of the document. */
const operationsOf = (doc: OpenApiDoc) =>
  Object.entries(doc.paths).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((m) => HTTP_METHODS.includes(m))
      .map((m) => `${m.toUpperCase()} ${pattern(path)}`),
  );

describe('Swagger docs (e2e)', () => {
  let t: TestApp;
  let global: OpenApiDoc;
  let core: OpenApiDoc;
  let planning: OpenApiDoc;
  let motdit: OpenApiDoc;
  let constants: OpenApiDoc;

  const fetchDoc = async (url: string) =>
    (await request(t.http).get(url).expect(200)).body as OpenApiDoc;

  beforeAll(async () => {
    t = await createTestApp({ swagger: true });
    global = await fetchDoc('/docs-json');
    core = await fetchDoc('/docs/core-json');
    planning = await fetchDoc('/docs/planning-json');
    motdit = await fetchDoc('/docs/motdit-json');
    constants = await fetchDoc('/docs/constants-json');
  });

  afterAll(() => t.app.close());

  it('serves the Swagger UI pages', async () => {
    for (const url of [
      '/docs',
      '/docs/core',
      '/docs/planning',
      '/docs/motdit',
      '/docs/constants',
    ]) {
      const res = await request(t.http).get(url).redirects(1);
      expect(res.status).toBe(200);
      expect(res.text).toContain('swagger');
    }
  });

  // ─────────────────────────────────────────────────────────────
  // /docs/constants — the front builds its i18n from it
  // ─────────────────────────────────────────────────────────────
  describe('/docs/constants', () => {
    it('exposes every response code with its value', () => {
      const schema = constants.components?.schemas?.ResponseCodes;

      expect(schema).toBeDefined();
      expect(schema.properties).toEqual(
        Object.fromEntries(
          Object.entries(ResponseCodes).map(([key, value]) => [
            key,
            { type: 'string', example: value },
          ]),
        ),
      );
    });

    it('exposes every audit action', () => {
      expect(constants.components?.schemas?.AuditAction).toMatchObject({
        type: 'string',
        enum: Object.values(AuditAction),
      });
    });

    it('exposes the planning constants with their values', () => {
      expect(
        constants.components?.schemas?.PlanningConstants?.properties,
      ).toEqual(
        Object.fromEntries(
          Object.entries(PlanningConstants).map(([key, value]) => [
            key,
            { type: 'integer', example: value },
          ]),
        ),
      );
    });

    it('exposes the 10-hue category palette', () => {
      expect(
        constants.components?.schemas?.PlanningConstants?.properties?.COLOR_MAX,
      ).toEqual({ type: 'integer', example: 10 });
    });

    it('exposes the Mot Dit constants, the score multiplier as a number', () => {
      const properties =
        constants.components?.schemas?.MotditConstants?.properties;

      expect(Object.keys(properties)).toEqual(Object.keys(MotditConstants));
      expect(properties.MAX_TRIES).toEqual({ type: 'integer', example: 6 });
      expect(properties.SCORE_NO_FIRST_LETTER_MULTIPLIER).toEqual({
        type: 'number',
        example: 1.2,
      });
    });

    it('contains no endpoint', () => {
      expect(constants.paths).toEqual({});
    });
  });

  // ─────────────────────────────────────────────────────────────
  // Audit actions — the front checks its list against the enum
  // ─────────────────────────────────────────────────────────────
  describe('AuditAction enum', () => {
    const ref = { $ref: '#/components/schemas/AuditAction' };

    it('is a shared schema listing every audit action', () => {
      for (const doc of [global, core]) {
        expect(doc.components?.schemas?.AuditAction).toEqual({
          type: 'string',
          enum: Object.values(AuditAction),
        });
      }
    });

    it('is referenced by the "action" query param of GET /admin/audit-logs', () => {
      const operation = core.paths['/admin/audit-logs'].get as {
        parameters: { name: string; in: string; schema?: unknown }[];
      };
      const param = operation.parameters.find(
        (p) => p.name === 'action' && p.in === 'query',
      );

      expect(param?.schema).toEqual(ref);
    });

    it('is referenced by the "action" field of AuditLogResponseDto', () => {
      expect(
        core.components?.schemas?.AuditLogResponseDto.properties.action,
      ).toEqual({ allOf: [ref] });
    });
  });

  // ─────────────────────────────────────────────────────────────
  // Path ids documented as UUID v7
  // ─────────────────────────────────────────────────────────────
  describe('path ids', () => {
    const pathParams = (doc: OpenApiDoc) =>
      Object.values(doc.paths).flatMap((item) =>
        Object.entries(item)
          .filter(([m]) => HTTP_METHODS.includes(m))
          .flatMap(([, op]) =>
            ((op as { parameters?: any[] }).parameters ?? []).filter(
              (p) => p.in === 'path',
            ),
          ),
      );

    it('documents every id path parameter as a UUID v7 string', () => {
      const params = pathParams(global).filter(
        (p) => p.name === 'id' || p.name.endsWith('Id'),
      );

      expect(params.length).toBeGreaterThan(0);
      for (const param of params) {
        expect(param.schema).toMatchObject({ type: 'string', format: 'uuid' });
        expect(param.schema.example).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        );
        expect(param.description).toBe('UUID v7');
      }
    });

    it('covers multi-id routes (DELETE /admin/users/{id}/sessions/{sessionId})', () => {
      const op = global.paths['/admin/users/{id}/sessions/{sessionId}']
        .delete as {
        parameters: { name: string; schema: { format: string } }[];
      };

      expect(op.parameters.map((p) => [p.name, p.schema.format])).toEqual([
        ['id', 'uuid'],
        ['sessionId', 'uuid'],
      ]);
    });

    it('keeps the own schema of the other path parameters (PUT /motdit/cycles/{lang}/{wordLength})', () => {
      const op = global.paths['/motdit/cycles/{lang}/{wordLength}'].put as {
        parameters: { name: string; in: string; schema: any }[];
      };
      const params = Object.fromEntries(
        op.parameters
          .filter((p) => p.in === 'path')
          .map((p) => [p.name, p.schema]),
      );

      expect(params.lang).not.toHaveProperty('format');
      expect(params.lang).toMatchObject({
        $ref: expect.stringMatching(/MotditLang$/),
      });
      expect(params.wordLength).toEqual({
        type: 'number',
        minimum: 5,
        maximum: 8,
      });
    });
  });

  // ─────────────────────────────────────────────────────────────
  // Permissions injected into the docs
  // ─────────────────────────────────────────────────────────────
  describe('permissions', () => {
    it('adds the route permissions to the operation description', () => {
      const op = global.paths['/admin/users/{id}'].delete;

      expect(op.description).toContain(
        `**Required permissions:** \`${Permissions.REALM_ADMIN}\`, \`${Permissions.ADMIN_USER_DELETE}\``,
      );
    });

    it('adds the class-level permissions to the operation description', () => {
      const op = global.paths['/admin/audit-logs'].get;

      expect(op.description).toContain(
        `**Required permissions:** \`${Permissions.REALM_AUDIT}\`, \`${Permissions.AUDIT_LOG_READ}\``,
      );
    });

    it('does not add a permissions note to routes without route permission', () => {
      const op = global.paths['/auth/login'].post;

      expect(op.description ?? '').not.toContain('Required permissions');
    });

    it.each([
      ['Admin / Users', Permissions.REALM_ADMIN],
      ['Admin / Roles', Permissions.REALM_ADMIN],
      ['Profiles', Permissions.REALM_PROFILE],
      ['Tasks', Permissions.REALM_TASK],
      ['Admin — Audit', Permissions.REALM_AUDIT],
    ])('adds the realm to the "%s" tag', (tagName, realm) => {
      const tag = global.tags?.find((t) => t.name === tagName);

      expect(tag?.description).toContain(`**Required realm:** \`${realm}\``);
    });

    it('only lists realms in the tag, not class-level permissions', () => {
      const tag = global.tags?.find((t) => t.name === 'Admin — Audit');

      expect(tag?.description).not.toContain(Permissions.AUDIT_LOG_READ);
    });

    it('does not add a realm to the "Auth" tag (no class-level permission)', () => {
      const tag = global.tags?.find((t) => t.name === 'Auth');

      expect(tag?.description ?? '').not.toContain('Required realm');
    });
  });

  // ─────────────────────────────────────────────────────────────
  // Completeness
  // ─────────────────────────────────────────────────────────────
  describe('completeness', () => {
    /** Every route registered in Express, except the Swagger routes themselves. */
    const appRoutes = () =>
      t.app
        .getHttpAdapter()
        .getInstance()
        .router.stack.filter((layer: any) => layer.route)
        .flatMap((layer: any) =>
          Object.keys(layer.route.methods).map(
            (m) => `${m.toUpperCase()} ${pattern(layer.route.path)}`,
          ),
        )
        .filter((route: string) => !/ \/docs(\/|-|$)/.test(route));

    it('/docs documents every route of the app', () => {
      expect([...operationsOf(global)].sort()).toEqual(
        [...new Set(appRoutes())].sort(),
      );
    });

    it('/docs/core documents every core route (auth, profiles, admin, audit, tasks) and only them', () => {
      const coreRoutes = appRoutes().filter((route: string) =>
        /^\w+ \/(auth|profiles|admin|tasks)(\/|$)/.test(route),
      );

      expect([...operationsOf(core)].sort()).toEqual(
        [...new Set(coreRoutes)].sort(),
      );
    });

    it('/docs/planning documents every planning route and only them', () => {
      const planningRoutes = appRoutes().filter((route: string) =>
        /^\w+ \/plannings(\/|$)/.test(route),
      );

      expect(planningRoutes.length).toBeGreaterThan(0);
      expect([...operationsOf(planning)].sort()).toEqual(
        [...new Set(planningRoutes)].sort(),
      );
    });

    it('/docs/motdit documents every Mot Dit route and only them', () => {
      const motditRoutes = appRoutes().filter((route: string) =>
        /^\w+ \/motdit(\/|$)/.test(route),
      );

      expect(motditRoutes.length).toBeGreaterThan(0);
      expect([...operationsOf(motdit)].sort()).toEqual(
        [...new Set(motditRoutes)].sort(),
      );
    });

    it('/docs/planning documents days as a list of 1 to 7 distinct ISO days, and no day', () => {
      const schemas = planning.components?.schemas ?? {};
      const days = {
        type: 'array',
        items: { type: 'integer', minimum: 1, maximum: 7 },
        minItems: 1,
        maxItems: 7,
        uniqueItems: true,
      };

      for (const dto of [
        'CreatePlanningEventDto',
        'InitialPlanningEventDto',
        'UpdatePlanningEventDto',
      ]) {
        expect(schemas[dto]?.properties?.days).toMatchObject(days);
        expect(schemas[dto]?.properties).not.toHaveProperty('day');
      }
      expect(schemas.PlanningEventResponseDto?.properties).toHaveProperty(
        'days',
      );
      expect(schemas.PlanningEventResponseDto?.properties).not.toHaveProperty(
        'day',
      );
      expect(schemas.CreatePlanningEventDto?.required).toContain('days');
      expect(schemas.UpdatePlanningEventDto?.required ?? []).not.toContain(
        'days',
      );
    });
  });

  // ─────────────────────────────────────────────────────────────
  // Success responses — the front reads `code` from the examples
  // ─────────────────────────────────────────────────────────────
  describe('success responses', () => {
    type Operation = {
      responses?: Record<
        string,
        { content?: Record<string, { schema?: { $ref?: string } }> }
      >;
    };

    /** "GET /auth/me" → schema name, for every 2xx response with a $ref. */
    const successSchemas = () =>
      Object.entries(global.paths).flatMap(([path, item]) =>
        Object.entries(item as Record<string, Operation>)
          .filter(([m]) => HTTP_METHODS.includes(m))
          .flatMap(([method, op]) =>
            Object.entries(op.responses ?? {})
              .filter(([status]) => status.startsWith('2'))
              .map(([, res]) => res.content?.['application/json']?.schema?.$ref)
              .filter((ref): ref is string => !!ref)
              .map((ref) => ({
                route: `${method.toUpperCase()} ${path}`,
                schema: ref.split('/').pop()!,
              })),
          ),
      );

    it('GET / is documented under the "Health" tag with HealthResponseDto', () => {
      const operation = global.paths['/']?.get as { tags?: string[] };

      expect(operation.tags).toEqual(['Health']);
      expect(successSchemas()).toContainEqual({
        route: 'GET /',
        schema: 'HealthResponseDto',
      });
    });

    it('no route documents the generic MessageResponseDto as its success response', () => {
      const generic = successSchemas()
        .filter(({ schema }) => schema === 'MessageResponseDto')
        .map(({ route }) => route);

      expect(generic).toEqual([]);
    });

    it('every success "code" example is an existing response code', () => {
      const codes = new Set<string>(Object.values(ResponseCodes));
      const schemas = global.components?.schemas ?? {};

      const invalid = successSchemas()
        .map(({ route, schema }) => ({
          route,
          example: schemas[schema]?.properties?.code?.example as
            | string
            | undefined,
        }))
        .filter(({ example }) => example !== undefined && !codes.has(example));

      expect(invalid).toEqual([]);
    });

    it('success responses with a "code" do not share the same example', () => {
      const schemas = global.components?.schemas ?? {};
      const byCode = new Map<string, Set<string>>();
      for (const { schema } of successSchemas()) {
        const code = schemas[schema]?.properties?.code?.example;
        if (code) byCode.set(code, (byCode.get(code) ?? new Set()).add(schema));
      }

      const shared = [...byCode].filter(([, s]) => s.size > 1);
      expect(shared).toEqual([]);
    });
  });
});
