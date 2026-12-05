import { INestApplication } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder, OpenAPIObject } from '@nestjs/swagger';
import { AuthModule } from './core/auth/auth.module.js';
import { ProfilesModule } from './core/profiles/profiles.module.js';
import { AdminModule } from './core/admin/admin.module.js';
import { AuditModule } from './core/audit/audit.module.js';
import { TasksModule } from './core/tasks/tasks.module.js';
import { ResponseCodes } from './common/constants/response-codes.js';
import { AuditAction } from './core/audit/audit-actions.constants.js';
import { PlanningModule } from './apps/planning/planning.module.js';
import { PlanningConstants } from './apps/planning/planning.constants.js';
import { MotditModule } from './apps/motdit/motdit.module.js';
import { MotditConstants } from './apps/motdit/motdit.constants.js';
import { UUID_V7_EXAMPLE } from './common/swagger/api-id-property.decorator.js';

const SWAGGER_SECTIONS = [
  { label: 'Global API', path: '/docs', description: 'All endpoints' },
  {
    label: 'Core API',
    path: '/docs/core',
    description: 'Auth, profiles, administration, audit, tasks',
  },
  {
    label: 'Planning API',
    path: '/docs/planning',
    description: 'Planning app: weekly plannings, categories, events',
  },
  {
    label: 'Mot Dit API',
    path: '/docs/motdit',
    description: 'Mot Dit word game: games, word cycles, sync, stats',
  },
  {
    label: 'Constants',
    path: '/docs/constants',
    description: 'Response codes and shared constants',
  },
];

type OperationExtensions = {
  tags?: string[];
  description?: string;
  parameters?: {
    name?: string;
    in?: string;
    description?: string;
    schema?: Record<string, unknown>;
  }[];
  'x-required-permissions'?: string[];
  'x-class-permissions'?: string[];
};

function swaggerNav(currentPath: string): string {
  const links = SWAGGER_SECTIONS.filter((s) => s.path !== currentPath)
    .map((s) => `- **[${s.label}](${s.path})** — ${s.description}`)
    .join('\n');
  return `\n\n## Documentation sections\n${links}`;
}

const HTTP_METHODS = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'options',
  'head',
  'trace',
];

function injectPermissionsInDescriptions(document: OpenAPIObject): void {
  for (const pathItem of Object.values(document.paths)) {
    for (const [method, operation] of Object.entries(
      pathItem as Record<string, OperationExtensions>,
    )) {
      if (!HTTP_METHODS.includes(method)) continue;
      const perms = [
        ...new Set([
          ...(operation['x-class-permissions'] ?? []),
          ...(operation['x-required-permissions'] ?? []),
        ]),
      ];
      if (perms.length) {
        operation.description =
          (operation.description ?? '') +
          `\n\n**Required permissions:** \`${perms.join('`, `')}\``;
      }
    }
  }
}

function injectRealmPermissionsInTags(document: OpenAPIObject): void {
  const tagRealms = new Map<string, Set<string>>();

  for (const pathItem of Object.values(document.paths)) {
    const pathItemRealms =
      (pathItem as OperationExtensions)['x-class-permissions'] ?? [];
    for (const [method, operation] of Object.entries(
      pathItem as Record<string, OperationExtensions>,
    )) {
      if (!HTTP_METHODS.includes(method)) continue;
      const opRealms = operation['x-class-permissions'] ?? [];
      const allRealms = [...new Set([...pathItemRealms, ...opRealms])].filter(
        (p) => p.startsWith('realm:'),
      );
      const tags = operation.tags ?? [];
      for (const tag of tags) {
        if (!tagRealms.has(tag)) tagRealms.set(tag, new Set());
        allRealms.forEach((p) => tagRealms.get(tag)!.add(p));
      }
    }
  }

  document.tags ??= [];
  for (const [tagName, realms] of tagRealms) {
    if (realms.size === 0) continue;
    const realmNote = `**Required realm:** \`${[...realms].join('`, `')}\``;
    const existing = document.tags.find((t) => t.name === tagName);
    if (existing) {
      existing.description = (existing.description ?? '') + '\n\n' + realmNote;
    } else {
      document.tags.push({ name: tagName, description: realmNote });
    }
  }
}

// "id", "eventId", "sessionId"...: other path params (e.g. lang) keep their own schema
const isIdParam = (name = '') => name === 'id' || name.endsWith('Id');

function documentPathIdsAsUuid(document: OpenAPIObject): void {
  for (const pathItem of Object.values(document.paths)) {
    for (const [method, operation] of Object.entries(
      pathItem as Record<string, OperationExtensions>,
    )) {
      if (!HTTP_METHODS.includes(method)) continue;
      for (const param of operation.parameters ?? []) {
        if (param.in !== 'path' || !isIdParam(param.name)) continue;
        param.schema = {
          ...param.schema,
          type: 'string',
          format: 'uuid',
          example: UUID_V7_EXAMPLE,
        };
        param.description ??= 'UUID v7';
      }
    }
  }
}

function buildDocument(
  app: INestApplication,
  document: OpenAPIObject,
): OpenAPIObject {
  injectPermissionsInDescriptions(document);
  injectRealmPermissionsInTags(document);
  documentPathIdsAsUuid(document);
  return document;
}

export function setupSwagger(app: INestApplication): void {
  // Global doc — all endpoints
  const globalDocument = buildDocument(
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('linked-me API')
        .setDescription(
          'linked-me platform API — full documentation' +
            '\n\n## Spec\n- [OpenAPI JSON](/docs-json)\n- [OpenAPI YAML](/docs-yaml)' +
            swaggerNav('/docs'),
        )
        .setVersion('1.0')
        .addCookieAuth('__Host-access_token')
        .build(),
    ),
  );
  SwaggerModule.setup('docs', app, globalDocument);

  // Core doc — auth, profiles, admin, audit, tasks
  const coreDocument = buildDocument(
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('linked-me — Core API')
        .setDescription(
          'Auth, profiles, administration, audit, tasks' +
            swaggerNav('/docs/core'),
        )
        .setVersion('1.0')
        .addCookieAuth('__Host-access_token')
        .build(),
      {
        include: [
          AuthModule,
          ProfilesModule,
          AdminModule,
          AuditModule,
          TasksModule,
        ],
        // AdminModule has no controller of its own: scan its imported
        // modules (AdminRolesModule, AdminUsersModule) too
        deepScanRoutes: true,
      },
    ),
  );
  SwaggerModule.setup('docs/core', app, coreDocument);

  // Planning app doc
  const planningDocument = buildDocument(
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('linked-me — Planning API')
        .setDescription(
          'Weekly plannings, their categories and events' +
            swaggerNav('/docs/planning'),
        )
        .setVersion('1.0')
        .addCookieAuth('__Host-access_token')
        .build(),
      { include: [PlanningModule] },
    ),
  );
  SwaggerModule.setup('docs/planning', app, planningDocument);

  // Mot Dit app doc
  const motditDocument = buildDocument(
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('linked-me — Mot Dit API')
        .setDescription(
          'Mot Dit word game: finished games, word cycles, sync, stats, history' +
            swaggerNav('/docs/motdit'),
        )
        .setVersion('1.0')
        .addCookieAuth('__Host-access_token')
        .build(),
      { include: [MotditModule] },
    ),
  );
  SwaggerModule.setup('docs/motdit', app, motditDocument);

  // Constants doc — response codes and shared constants
  const constantsDocument = buildDocument(
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('linked-me — Constants')
        .setDescription(
          'Response codes and shared constants for client-side i18n' +
            swaggerNav('/docs/constants'),
        )
        .setVersion('1.0')
        .build(),
    ),
  );
  constantsDocument.paths = {};
  constantsDocument.components = {
    schemas: {
      ResponseCodes: {
        description: 'Machine-readable response codes for client-side i18n',
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(ResponseCodes).map(([key, value]) => [
            key,
            { type: 'string', example: value },
          ]),
        ),
      },
      AuditAction: {
        description: 'Audit log actions (GET /admin/audit-logs)',
        type: 'string',
        enum: Object.values(AuditAction),
      },
      PlanningConstants: {
        description: 'Planning app limits and value ranges',
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(PlanningConstants).map(([key, value]) => [
            key,
            { type: 'integer', example: value },
          ]),
        ),
      },
      MotditConstants: {
        description: 'Mot Dit limits, sync settings and score coefficients',
        type: 'object',
        properties: Object.fromEntries(
          Object.entries(MotditConstants).map(([key, value]) => [
            key,
            // SCORE_NO_FIRST_LETTER_MULTIPLIER is 1.2
            {
              type: Number.isInteger(value) ? 'integer' : 'number',
              example: value,
            },
          ]),
        ),
      },
    },
  };
  SwaggerModule.setup('docs/constants', app, constantsDocument);

  // Future apps: add a new buildDocument + SwaggerModule.setup('docs/<app>', ...) here
}
