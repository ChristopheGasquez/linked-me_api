import request from 'supertest';
import {
  Permissions as P,
  type Permission,
} from '../../src/core/auth/permissions.constants.js';
import { createTestApp, type TestApp } from '../setup/app.factory.js';
import { authCookie, createVerifiedUser } from '../setup/auth.helper.js';
import { cleanDatabase } from '../setup/db.js';
import { UNKNOWN_ID } from '../setup/test-id.js';
import { createUserWithPermissions } from '../setup/permissions.helper.js';

/**
 * Route security net: every route of the app must be listed in exactly one
 * of the three tables below. Adding a route without listing it fails the
 * "route inventory" test.
 *
 * Path params use UNKNOWN_ID (never an existing id): guards run before pipes and
 * handlers, so 400/404 still prove that access was granted.
 */

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Route = {
  method: Method;
  path: string;
  /** Route pattern for the inventory when path params are not UUIDs. */
  template?: string;
};
type ProtectedRoute = Route & {
  permissions: readonly Permission[];
  /** The call deletes the calling user: use a dedicated one. */
  destructive?: boolean;
};

const NO_ID = UNKNOWN_ID;

const PROTECTED_ROUTES: ProtectedRoute[] = [
  // Planning app
  { method: 'get', path: '/plannings', permissions: [P.REALM_PLANNING] },
  {
    method: 'get',
    path: `/plannings/${NO_ID}`,
    permissions: [P.REALM_PLANNING],
  },
  { method: 'post', path: '/plannings', permissions: [P.REALM_PLANNING] },
  {
    method: 'put',
    path: `/plannings/${NO_ID}`,
    permissions: [P.REALM_PLANNING],
  },
  {
    method: 'delete',
    path: `/plannings/${NO_ID}`,
    permissions: [P.REALM_PLANNING],
  },
  {
    method: 'delete',
    path: `/plannings/${NO_ID}/events`,
    permissions: [P.REALM_PLANNING],
  },
  {
    method: 'post',
    path: `/plannings/${NO_ID}/events`,
    permissions: [P.REALM_PLANNING],
  },
  {
    method: 'patch',
    path: `/plannings/${NO_ID}/events/${NO_ID}`,
    permissions: [P.REALM_PLANNING],
  },
  {
    method: 'post',
    path: `/plannings/${NO_ID}/events/${NO_ID}/detach`,
    permissions: [P.REALM_PLANNING],
  },
  {
    method: 'delete',
    path: `/plannings/${NO_ID}/events/${NO_ID}`,
    permissions: [P.REALM_PLANNING],
  },
  // Mot Dit app
  { method: 'post', path: '/motdit/games', permissions: [P.REALM_MOTDIT] },
  { method: 'get', path: '/motdit/sync', permissions: [P.REALM_MOTDIT] },
  { method: 'get', path: '/motdit/stats', permissions: [P.REALM_MOTDIT] },
  { method: 'get', path: '/motdit/games', permissions: [P.REALM_MOTDIT] },
  { method: 'delete', path: '/motdit/data', permissions: [P.REALM_MOTDIT] },
  {
    method: 'put',
    path: '/motdit/cycles/fr/6',
    template: '/motdit/cycles/:lang/:wordLength',
    permissions: [P.REALM_MOTDIT],
  },
  // Admin — roles
  {
    method: 'get',
    path: '/admin/roles',
    permissions: [P.REALM_ADMIN, P.ADMIN_ROLE_READ],
  },
  {
    method: 'get',
    path: `/admin/roles/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_ROLE_READ],
  },
  {
    method: 'post',
    path: '/admin/roles',
    permissions: [P.REALM_ADMIN, P.ADMIN_ROLE_MANAGE],
  },
  {
    method: 'delete',
    path: `/admin/roles/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_ROLE_MANAGE],
  },
  {
    method: 'post',
    path: `/admin/roles/${NO_ID}/permissions`,
    permissions: [P.REALM_ADMIN, P.ADMIN_ROLE_MANAGE],
  },
  {
    method: 'delete',
    path: `/admin/roles/${NO_ID}/permissions/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_ROLE_MANAGE],
  },
  {
    method: 'get',
    path: '/admin/permissions',
    permissions: [P.REALM_ADMIN, P.ADMIN_PERMISSION_READ],
  },
  // Admin — users
  {
    method: 'get',
    path: '/admin/users',
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_READ],
  },
  {
    method: 'get',
    path: `/admin/users/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_READ],
  },
  {
    method: 'post',
    path: `/admin/users/${NO_ID}/roles`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_ASSIGN_ROLE],
  },
  {
    method: 'delete',
    path: `/admin/users/${NO_ID}/roles/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_ASSIGN_ROLE],
  },
  {
    method: 'delete',
    path: `/admin/users/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_DELETE],
  },
  {
    method: 'get',
    path: `/admin/users/${NO_ID}/sessions`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_SESSION_READ],
  },
  {
    method: 'delete',
    path: `/admin/users/${NO_ID}/sessions/${NO_ID}`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_SESSION_REVOKE],
  },
  {
    method: 'delete',
    path: `/admin/users/${NO_ID}/sessions`,
    permissions: [P.REALM_ADMIN, P.ADMIN_USER_SESSION_REVOKE],
  },
  // Audit
  {
    method: 'get',
    path: '/admin/audit-logs',
    permissions: [P.REALM_AUDIT, P.AUDIT_LOG_READ],
  },
  // Profiles
  {
    method: 'get',
    path: `/profiles/${NO_ID}`,
    permissions: [P.REALM_PROFILE, P.PROFILE_READ],
  },
  {
    method: 'patch',
    path: '/profiles/me',
    permissions: [P.REALM_PROFILE, P.PROFILE_UPDATE_OWN],
  },
  {
    method: 'patch',
    path: '/profiles/me/password',
    permissions: [P.REALM_PROFILE, P.PROFILE_UPDATE_OWN],
  },
  {
    method: 'delete',
    path: '/profiles/me',
    permissions: [P.REALM_PROFILE, P.PROFILE_DELETE_OWN],
    destructive: true,
  },
  // Tasks
  { method: 'get', path: '/tasks', permissions: [P.REALM_TASK] },
  {
    method: 'post',
    path: '/tasks/cleanup-unverified-users',
    permissions: [P.REALM_TASK, P.TASK_CLEAN_USERS],
  },
  {
    method: 'post',
    path: '/tasks/cleanup-expired-tokens',
    permissions: [P.REALM_TASK, P.TASK_CLEAN_TOKENS],
  },
  {
    method: 'post',
    path: '/tasks/cleanup-orphaned-permissions',
    permissions: [P.REALM_TASK, P.TASK_CLEAN_PERMISSIONS],
  },
  {
    method: 'post',
    path: '/tasks/cleanup-audit-logs',
    permissions: [P.REALM_TASK, P.TASK_CLEAN_AUDIT],
  },
];

/** JWT required, no permission. */
const AUTHENTICATED_ROUTES: Route[] = [
  { method: 'get', path: '/auth/me' },
  { method: 'post', path: '/auth/logout-all' },
  { method: 'get', path: '/auth/sessions' },
  { method: 'delete', path: `/auth/sessions/${NO_ID}` },
];

/** No JWT (refresh/logout authenticate with the refresh cookie). */
const PUBLIC_ROUTES: Route[] = [
  { method: 'get', path: '/' },
  { method: 'post', path: '/auth/register' },
  { method: 'post', path: '/auth/login' },
  { method: 'get', path: '/auth/verify-email' },
  { method: 'post', path: '/auth/resend-verification' },
  { method: 'post', path: '/auth/forgot-password' },
  { method: 'post', path: '/auth/reset-password' },
  { method: 'post', path: '/auth/refresh' },
  { method: 'post', path: '/auth/logout' },
];

/** "/admin/roles/<uuid>" → "/admin/roles/:param" */
const pattern = (path: string) =>
  path.replace(/\/([0-9a-f]{8}-[0-9a-f-]{27}|:[^/]+)/g, '/:param');

describe('Route security (e2e)', () => {
  let t: TestApp;

  /** One user per permission set (registration is slow because of bcrypt). */
  const tokenCache = new Map<string, Promise<string>>();
  const tokenFor = (perms: readonly Permission[]) => {
    const key = [...perms].sort().join(',');
    if (!tokenCache.has(key)) {
      tokenCache.set(
        key,
        createUserWithPermissions(t, perms).then((u) => u.accessToken),
      );
    }
    return tokenCache.get(key)!;
  };

  const call = (route: Route, token?: string) => {
    const req = request(t.http)[route.method](route.path);
    return token ? req.set(authCookie(token)) : req;
  };

  beforeAll(async () => {
    t = await createTestApp();
    await cleanDatabase(t.prisma);
  });

  afterAll(() => t.app.close());

  describe.each(PROTECTED_ROUTES)('$method $path', (route) => {
    it('401 without token', async () => {
      await call(route).expect(401);
    });

    it.each(route.permissions)('403 when missing "%s"', async (missing) => {
      const token = await tokenFor(
        route.permissions.filter((p) => p !== missing),
      );
      const res = await call(route, token).expect(403);
      expect(res.body.code).toBe('auth.permission.denied');
    });

    it('access granted with exactly the required permissions', async () => {
      const token = route.destructive
        ? (await createUserWithPermissions(t, route.permissions)).accessToken
        : await tokenFor(route.permissions);
      const res = await call(route, token);
      expect([401, 403]).not.toContain(res.status);
    });
  });

  describe.each(AUTHENTICATED_ROUTES)('$method $path', (route) => {
    it('401 without token', async () => {
      await call(route).expect(401);
    });

    it('access granted to a user without any permission', async () => {
      const token = await tokenFor([]);
      const res = await call(route, token);
      expect([401, 403]).not.toContain(res.status);
    });
  });

  describe.each(PUBLIC_ROUTES)('$method $path', (route) => {
    // a business 401 with a code (e.g. auth.refresh.invalid_token without
    // cookie) is fine: only the guards' 401 without code or a 403 is not
    it('reachable without token', async () => {
      const res = await call(route);
      expect(res.status).not.toBe(403);
      if (res.status === 401) expect(res.body.code).toEqual(expect.any(String));
    });
  });

  it('route inventory: every app route is listed in exactly one table', () => {
    const router = t.app.getHttpAdapter().getInstance().router;
    const appRoutes: string[] = router.stack
      .filter((layer: any) => layer.route)
      .flatMap((layer: any) =>
        Object.keys(layer.route.methods).map(
          (m) => `${m.toUpperCase()} ${pattern(layer.route.path)}`,
        ),
      );

    const listed = [
      ...PROTECTED_ROUTES,
      ...AUTHENTICATED_ROUTES,
      ...PUBLIC_ROUTES,
    ].map((r) => `${r.method.toUpperCase()} ${pattern(r.template ?? r.path)}`);

    expect(new Set(listed).size).toBe(listed.length); // no duplicates
    expect([...appRoutes].sort()).toEqual([...listed].sort());
  });

  it('sanity: a regular verified user (USER role) cannot reach admin routes', async () => {
    const user = await createVerifiedUser(t);
    const res = await call(
      { method: 'get', path: '/admin/users' },
      user.accessToken,
    ).expect(403);
    expect(res.body.code).toBe('auth.permission.denied');
  });
});
