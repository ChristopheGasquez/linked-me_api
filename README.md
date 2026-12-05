# linked-me API

![Node](https://img.shields.io/badge/node-22+-339933?logo=node.js&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Railway](https://img.shields.io/badge/deploy-Railway-0B0D0E?logo=railway&logoColor=white)

API REST pour la plateforme linked-me.

## Table of contents

- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Testing](#testing)
- [API Documentation](#api-documentation)
- [Authentication](#authentication)
- [Response format](#response-format)
- [Rate Limiting](#rate-limiting)
- [Captcha (Cloudflare Turnstile)](#captcha-cloudflare-turnstile)
- [Architecture](#architecture)
- [Cron Jobs](#cron-jobs)
- [Identifiers](#identifiers)
- [Pagination](#pagination)
- [Deployment](#deployment)
- [Git flow](#git-flow)

## Getting started

### Prerequisite

- Node.js 22+
- PostgreSQL 17

### Installation

```bash
npm install
```

### Configuration

Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection URL |
| `JWT_SECRET` | HS256 secret for access tokens, at least 32 bytes (the API refuses to start otherwise) |
| `ACCESS_TOKEN_TTL_MINUTES` | Access token lifetime in minutes (default: `10`) |
| `COOKIE_SECURE` | `false` only for local http dev: drops `Secure` and the `__Host-` prefix (default: `true`) |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh session lifetime in days, extended on every refresh (default: `7`) |
| `PORT` | Server port (default: `3000`) |
| `NODE_ENV` | Environment (`development` / `production`) |
| `APP_URL` | API base URL (used in email links) |
| `FRONTEND_URL` | Frontend URL for password reset links (optional, falls back to `APP_URL`) |
| `MAIL_FROM` | Sender email address (must be verified in Resend) |
| `RESEND_API_KEY` | API key for transactional emails (Resend) |
| `ADMIN_ORIGINS` | Comma-separated admin front origins (exact `scheme://host[:port]`), allowed by CORS and the Origin guard on every route (required) |
| `APP_ORIGINS` | Comma-separated origins of the other apps, allowed on every route except `/admin/*` and `/tasks/*` (optional) |
| `ALLOWED_REDIRECT_ORIGINS` | Comma-separated origins allowed for `callbackUrl` in emails (optional, `callbackUrl` rejected if unset) |
| `ADMIN_EMAIL` | Initial admin account email |
| `ADMIN_PASSWORD` | Initial admin account password |
| `UNVERIFIED_USER_TTL_HOURS` | Hours before unverified accounts are deleted (default: `24`) |
| `AUDIT_LOG_TTL_DAYS` | Days before audit logs are deleted by the nightly cron (default: `30`) |
| `SWAGGER_ENABLED` | Set to `true` to enable Swagger UI |
| `CLIENT_IP_HEADER` | Header holding the client IP, overwritten by a trusted proxy (Railway: `x-real-ip`), used as the rate limiting key (unset = `req.ip`) |
| `TURNSTILE_ENABLED` | Set to `true` to require a Cloudflare Turnstile captcha on public auth routes (must be `true` in production) |
| `TURNSTILE_SECRET_KEY` | Turnstile widget secret key (required when `TURNSTILE_ENABLED=true`) |

### Database

```bash
# Apply migrations
npx prisma migrate dev

# Generate Prisma client (also included in npm run build)
npx prisma generate

# Seed the database (roles, permissions, admin)
npx prisma db seed
```

> **Re-run the seed after pulling a new permission.** Permissions are defined in
> `src/core/auth/permissions.constants.ts` (apps: `src/apps/<app>/<app>.permissions.ts`,
> merged into it) and created by the seed (upserts only,
> safe to re-run). On Railway the seed runs on every start; locally `start:dev`
> does not run it, so run `npx prisma db seed` after each change to that file,
> otherwise the new permissions are missing from the database and the routes
> using them answer 403. A running server keeps each user's permissions in cache
> for up to 5 min: restart it or wait.

### Run

```bash
# Development (watch mode)
npm run start:dev

# Production
npm run build
npm run start:prod
```

## Scripts

| Script | Description |
|--------|-------------|
| `npm run build` | Generate Prisma client + compile TypeScript |
| `npm run start:dev` | Start server in watch mode |
| `npm run start:prod` | Start compiled build |
| `npm run prisma:migrate` | Create/apply a migration |
| `npm run prisma:seed` | Seed database (upsert roles, permissions, admin) |
| `npm run prisma:reset` | Full database reset + re-seed |
| `npm run prisma:studio` | Open Prisma Studio (visual DB browser) |
| `npm test` | Run unit tests |
| `npm run test:watch` | Run unit tests in watch mode |
| `npm run test:cov` | Run unit + E2E tests with a merged coverage report (requires the test database) |
| `npm run test:e2e` | Run E2E tests (requires a local `linked_me_test` database) |
| `npm run lint` | Lint and auto-fix |
| `npm run lint:check` | Lint without fixing (CI) |
| `npm run typecheck` | Type-check the whole project, tests included (CI) |

## Testing

Two layers, both on [Vitest](https://vitest.dev): **unit tests** next to the code (`src/**/*.spec.ts`, mocked dependencies) and **E2E tests** in `test/` (Supertest, real PostgreSQL test database).

👉 Strategy, setup, architecture and conventions: **[test/README.md](test/README.md)**

```bash
npm test           # unit tests
npm run test:e2e   # E2E tests (one-time setup: see test/README.md)
npm run test:cov   # unit + E2E tests, merged coverage report (coverage/)
```

**Coverage:** ~91% lines (merged unit + E2E, V8 provider). Unit tests: 153 tests across 16 suites, 100% statement coverage on all services (`auth`, `profiles`, `admin/users`, `admin/roles`, `audit`, `tasks`, `mail`, user cache), guards, JWT strategy, exception filters and `src/common/` utilities.

**Excluded from coverage:** `main.ts`, `*.module.ts` (declarative wiring) and `*.mock.ts` (test helpers). Controllers and DTOs are not unit-tested: E2E tests cover them (see [test/README.md](test/README.md)).

**Stack:** [Vitest](https://vitest.dev) with SWC (`unplugin-swc`, needed for Nest decorator metadata), [vitest-mock-extended](https://github.com/eratio08/vitest-mock-extended) for type-safe Prisma mocks, `vi.mock()` for external modules (bcrypt, resend). Test globals (`describe`, `it`, `expect`, `vi`) are enabled, no import needed.

## API Documentation

Swagger is available when `SWAGGER_ENABLED=true` (disabled by default):
- `/docs` — full API documentation
- `/docs/core` — core (auth, profiles, admin, audit, tasks)
- `/docs/planning` — planning app (plannings, categories, events)
- `/docs/motdit` — Mot Dit word game (games, word cycles, sync, stats, history)
- `/docs/constants` — response codes (for client-side i18n)

A Postman collection is available in [`docs/`](docs/) for testing all endpoints.

## Authentication

The API authenticates with **HttpOnly cookies** only (no token in bodies, no `Authorization` header):

- `__Host-access_token`: JWT (HS256), 10 min; `__Host-refresh_token`: opaque `<sessionId>.<secret>` (only a SHA-256 hash is stored), sliding 7 days
- Attributes: `HttpOnly; Secure; SameSite=Strict; Path=/`, no `Domain` (host-only on the API)
- Clients send `credentials: 'include'` / `withCredentials: true`; on a 401 without `code`, call `POST /auth/refresh` then retry
- `logout`, `logout-all`, password change / reset, account deletion and revoking the current session clear the cookies

Refresh tokens rotate (max 10 active sessions per user):

- The session id stays the same across rotations; each refresh issues a new secret and extends the session.
- A refresh with the previous secret within 30 s of a rotation (concurrent requests) sets only a new access cookie (the refresh cookie set by the other request is kept).
- Any other old or unknown secret for a session is treated as a reuse: the session is revoked (`auth.refresh.token_reused`, audit `session.reuse_detected`).

```mermaid
flowchart TD
    A[POST /auth/register] --> B[Verification email sent]
    B --> C[GET /auth/verify-email?token=...]
    C --> D[POST /auth/login]
    C -- not received --> E[POST /auth/resend-verification]
    E --> B

    D --> F[cookies: access 10min + refresh 7d]
    F --> G[API calls\nwithCredentials]
    G -- expired --> H[POST /auth/refresh]
    H -- rotation --> F

    F --> I[POST /auth/logout]
    F --> J[POST /auth/logout-all]
    F --> K[DELETE /auth/sessions/:id]

    D -- forgot? --> L[POST /auth/forgot-password]
    L --> M[Reset email sent]
    M --> N[POST /auth/reset-password]
    N --> O[All sessions revoked]
```

## Response format

### Success responses

All success responses include a machine-readable `code` field for client-side i18n:

```json
{ "message": "Logged out successfully", "code": "auth.logout.success" }
```

### Business error responses

All HTTP errors are normalized to:

```json
{
  "statusCode": 401,
  "error": "Unauthorized",
  "message": "Invalid credentials",
  "code": "auth.login.invalid_credentials"
}
```

The `code` field follows the format `module.action.result`. All available codes are defined in [`src/common/constants/response-codes.ts`](src/common/constants/response-codes.ts).

### Validation error responses (400)

When request body validation fails, the response includes a structured `params` object:

```json
{
  "statusCode": 400,
  "error": "BAD_REQUEST",
  "message": "Password must contain at least one uppercase letter, one number and one special character",
  "code": "validation.failed",
  "params": {
    "fields": [
      { "key": "password", "code": "validation.password.matches" },
      { "key": "email", "code": "validation.email.isEmail" }
    ]
  }
}
```

- `params.fields[n].key` — the invalid field name
- `params.fields[n].code` — machine-readable code following `validation.{field}.{constraint}`, usable for client-side i18n

## Rate Limiting

All endpoints are limited to **60 requests per minute** per IP.
Authentication endpoints (`/auth/login`, `/auth/register`) have a stricter limit: **10 requests per 15 minutes** per IP.
`/auth/resend-verification` is limited to **3 requests per hour** per IP. Exceeding these limits returns a `429 Too Many Requests`.

The client IP is read from the header named by `CLIENT_IP_HEADER` (falls back to the socket address when unset).
Only set it to a header that the reverse proxy **overwrites** on every request (Railway: `x-real-ip`), never `X-Forwarded-For`,
which clients can forge. Requests that bypass the proxy (e.g. Railway private network `*.railway.internal`) can set it freely.

Rate limit errors follow the same normalized format as other errors, with `params.retryAfter` indicating how many seconds to wait before retrying:

```json
{
  "statusCode": 429,
  "error": "TOO_MANY_REQUESTS",
  "message": "Too Many Requests",
  "code": "throttle.too_many_requests",
  "params": { "retryAfter": 42 }
}
```

## Captcha (Cloudflare Turnstile)

When `TURNSTILE_ENABLED=true`, these routes require a [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) token in the `X-Turnstile-Token` header:
`POST /auth/register`, `/auth/login`, `/auth/forgot-password`, `/auth/resend-verification`.

The token is checked with Cloudflare (with the client IP, see `CLIENT_IP_HEADER`) after rate limiting:

| Status | Code | Meaning |
|--------|------|---------|
| `400` | `captcha.missing` | No token in `X-Turnstile-Token` |
| `403` | `captcha.invalid` | Token rejected (invalid, expired or already used) |
| `503` | `captcha.unavailable` | Cloudflare unreachable or misconfigured secret key: the request is refused |

A token is single use and valid 5 minutes: the frontend must reset the widget after each failed request.
The allowed frontend domains are set on the widget in the Cloudflare dashboard, not in the API.

Local development: keep `TURNSTILE_ENABLED=false`, or use Cloudflare's test keys
(site key `1x00000000000000000000AA`, secret key `1x0000000000000000000000000000000AA`, token `XXXX.DUMMY.TOKEN.XXXX`).

Going to production: deploy the API with `TURNSTILE_ENABLED=false`, deploy the frontend sending the header,
then set `TURNSTILE_SECRET_KEY` and `TURNSTILE_ENABLED=true` — enabling it first would block every sign-in.

Access control is based on **RBAC** (Role-Based Access Control):
- Each user has one or more **roles** (USER, ADMIN...)
- Each role has **permissions** (e.g. `realm:admin`, `admin:role:read`, `profile:read`)
- Routes are protected by permission-based guards

## Architecture

```
src/
├── core/               # Core modules shared across all apps
│   ├── auth/           #   Authentication (JWT, guards, decorators, permissions)
│   ├── admin/          #   Administration
│   │   ├── roles/      #     Roles + permissions management
│   │   └── users/      #     Full user management (with roles)
│   ├── profiles/       #   Public user profiles (limited fields)
│   ├── mail/           #   Email service (Resend)
│   ├── tasks/          #   Scheduled tasks (cron jobs + manual trigger endpoints)
│   └── prisma/         #   PrismaModule (service + connection)
├── apps/               # Business app modules, each with its own route prefix
│   ├── planning/       #   Weekly plannings (/plannings)
│   └── motdit/         #   Mot Dit word game (/motdit)
├── common/             # Shared utilities (pagination, DTOs)
├── app.module.ts       # Root module
└── main.ts             # Bootstrap
prisma/
├── schema/             # Prisma schema, one file per area
│   ├── core.prisma     #   generator, datasource, core models (Postgres schema "public")
│   ├── planning.prisma #   planning app models (Postgres schema "planning")
│   └── motdit.prisma   #   Mot Dit app models (Postgres schema "motdit")
└── migrations/
```

### Apps

Each app in `src/apps/` is built to be moved to its own service and database one day:

- **Own Postgres schema** (`@@schema("<app>")`), no relation to core models: users are referenced by a plain `ownerId` (no foreign key).
- **Depends on core only through** the auth guards and decorators, `PrismaService` (its own models only) and `src/common/`.
- **Own registries** merged into the global ones: `<app>.permissions.ts` (into `Permissions`, so the seed creates them and the orphaned-permissions cleanup keeps them), `<app>.response-codes.ts` (into `ResponseCodes`, prefix `<app>.`), constants exposed in `/docs/constants`.
- **Account deletion**: core emits `user.deleted` (`src/common/events/user-events.ts`, awaited); each app listens and purges the user's data.
- **No audit logging**: audit logs are an administration feature; an app handles its own needs.
- Own Swagger doc (`/docs/<app>`) and E2E tests in `test/apps/<app>/`.

## Cron Jobs

Scheduled tasks run automatically via `TasksModule`:

| Task | Schedule | Action |
|------|----------|--------|
| Cleanup unverified users | Every 6 hours | Deletes unverified accounts older than `UNVERIFIED_USER_TTL_HOURS` |
| Cleanup expired tokens | Daily at 2:00 AM | Deletes expired rows in `refresh_tokens` and `password_resets` |
| Cleanup audit logs | Daily at 3:00 AM | Deletes audit logs older than `AUDIT_LOG_TTL_DAYS` (default: 30 days) |

All tasks can also be triggered manually via `POST /tasks/*` (requires `realm:task` permission). `GET /tasks` lists them with their cron, effective config, whether the current user can run them (`canRun`) and their last run (from the audit logs).

## Identifiers

Every id (users, roles, permissions, sessions, audit logs, tokens) is a **UUID v7**, generated by Prisma (`@default(uuid(7)) @db.Uuid`). UUID v7 starts with a timestamp, so ids are not guessable but stay ordered by creation (B-tree friendly inserts, `sortBy=id` follows creation order).

Path ids are validated with `ParseUUIDPipe({ version: '7' })`: a malformed id or a UUID of another version returns `400` (`Validation failed (uuid v 7 is expected)`), an unknown UUID v7 returns `404`.

## Pagination

List endpoints support offset-based pagination with search and filters.

**Query parameters:**

| Parameter | Default | Description |
|-----------|---------|-------------|
| `page` | `1` | Page number |
| `limit` | `20` | Items per page (max 100) |
| `sortBy` | `createdAt` | Sort field |
| `sortOrder` | `desc` | Sort direction (`asc` / `desc`) |
| `search` | — | Text search (depends on endpoint) |

**Response format:**

```json
{
  "data": [...],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8,
    "sortBy": "createdAt",
    "sortOrder": "desc",
    "search": "john",
    "filters": { "role": "ADMIN" }
  }
}
```

Each endpoint may support additional filters (e.g. `role`, `isEmailChecked` for `GET /admin/users`).

## Deployment

Deployed on **Railway** via push to `master`.

- Build: `npm run build`
- Start: migrations + seed + server (automatic)
- Config: `railway.toml`
- Required variable: `CLIENT_IP_HEADER=x-real-ip`, otherwise every client shares the proxy addresses and per-IP rate limiting is ineffective

## Git flow

- `master` — production (protected, merge via PR only)
- `develop` — integration
- `feature/*` — feature branches from develop

Branch protection rules:
- `master`: PR required, CI must pass, branch must be up to date before merging
- `develop`: PR required, CI must pass

Merge strategy: feature → develop via **squash merge**, develop → master via **merge commit**.

## Release workflow

Steps to release a new version to production:

**1. Bump the version on `develop`**

```bash
git checkout develop
git pull origin develop
npm version patch --no-git-tag-version   # or minor / major
git add package.json
git commit -m "chore: bump version to x.y.z"
git push origin develop
```

Use `patch` for bug fixes, `minor` for new features, `major` for breaking changes.

**2. Open a PR from `develop` → `master` and merge (merge commit)**

**3. Tag `master`**

```bash
git checkout master
git pull origin master
git tag vx.y.z
git push origin vx.y.z
```

**4. Resync `develop` with `master`**

```bash
git checkout develop
git pull origin master --no-rebase
git push origin develop
```

**5. Create a GitHub Release** from the tag `vx.y.z` via the GitHub UI.

## Author

**Christophe Gasquez** — [GitHub](https://github.com/ChristopheGasquez)
