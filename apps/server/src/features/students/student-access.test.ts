import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { AccessTokenPayload } from '../auth/token.service';

// Real router, token check and role check; only the controller is stubbed, so
// "got through" means 200 and nothing touches a database.
vi.mock('./student.controller', () => ({
  studentController: new Proxy(
    {},
    { get: () => (_req: unknown, res: { json: (b: unknown) => void }) => res.json({ reached: true }) }
  ),
}));

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/unit-test-unused';
process.env.JWT_ACCESS_SECRET ??= 'unit-test-access-secret';
process.env.JWT_REFRESH_SECRET ??= 'unit-test-refresh-secret';

let server: Server;
let call: (method: string, path: string, role?: string) => Promise<number>;

beforeAll(async () => {
  const { default: express } = await import('express');
  const { default: studentRouter } = await import('./student.routes');
  const { errorHandler } = await import('../../middlewares/errorHandler');
  const { tokenService } = await import('../auth/token.service');

  const app = express();
  app.use('/students', studentRouter);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/students`;

  call = async (method, path, role) => {
    const headers: Record<string, string> = {};
    if (role) {
      const payload = { userId: 'u1', email: 'u@test', role, schoolId: 's1', firstName: 'A', lastName: 'B' };
      headers.Authorization = `Bearer ${tokenService.generateAccessToken(payload as AccessTokenPayload)}`;
    }
    return (await fetch(`${base}${path}`, { method, headers })).status;
  };
}, 60_000);

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

const STAFF_ROUTES = [
  ['GET', '/'],
  ['GET', '/search'],
  ['GET', '/st1'],
  ['PATCH', '/st1/roll-number'],
  ['PATCH', '/st1/name'],
  ['GET', '/st1/notes'],
  ['POST', '/st1/notes'],
  ['PATCH', '/st1/notes/n1'],
  ['DELETE', '/st1/notes/n1'],
];

// Narrower or separately gated writes; listed so a parent or driver is
// shown to be shut out of the whole router.
const OTHER_WRITES = [
  ['POST', '/'],
  ['POST', '/quick-import'],
  ['PATCH', '/st1'],
  ['PATCH', '/st1/status'],
  ['PATCH', '/st1/fee-profile'],
  ['POST', '/st1/photo'],
  ['DELETE', '/st1/photo'],
  ['DELETE', '/st1'],
];

describe('students API access', () => {
  it.each([...STAFF_ROUTES, ...OTHER_WRITES])('%s %s is closed to parents and drivers', async (method, path) => {
    expect(await call(method, path)).toBe(401);
    for (const role of ['parent', 'driver']) {
      expect(await call(method, path, role), role).toBe(403);
    }
  });

  it.each(STAFF_ROUTES)('%s %s is open to school staff', async (method, path) => {
    for (const role of ['admin', 'principal', 'incharge', 'reception', 'accountant', 'teacher']) {
      expect(await call(method, path, role), role).toBe(200);
    }
  });

  it('only lets the roles that can edit a student change their status', async () => {
    for (const role of ['admin', 'reception', 'accountant']) {
      expect(await call('PATCH', '/st1/status', role), role).toBe(200);
    }
    expect(await call('PATCH', '/st1/status', 'teacher')).toBe(403);
  });
});
