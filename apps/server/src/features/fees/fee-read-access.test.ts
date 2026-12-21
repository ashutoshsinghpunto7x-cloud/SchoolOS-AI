import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { AccessTokenPayload } from '../auth/token.service';

// Real routers, token check and role check; only the controllers are stubbed, so
// "got through" means 200 and nothing touches a database.
const stub = vi.hoisted(() => () =>
  new Proxy({}, { get: () => (_req: unknown, res: { json: (b: unknown) => void }) => res.json({ reached: true }) })
);
vi.mock('./fee.controller', () => ({ feeController: stub() }));
vi.mock('./fee-structure.controller', () => ({ feeStructureController: stub() }));
vi.mock('./collection-schedule.controller', () => ({ collectionScheduleController: stub() }));

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/unit-test-unused';
process.env.JWT_ACCESS_SECRET ??= 'unit-test-access-secret';
process.env.JWT_REFRESH_SECRET ??= 'unit-test-refresh-secret';

let server: Server;
let get: (path: string, role?: string) => Promise<number>;

beforeAll(async () => {
  const { default: express } = await import('express');
  const { default: feeRouter } = await import('./fee.routes');
  const { default: feeStructureRouter } = await import('./fee-structure.routes');
  const { default: collectionScheduleRouter } = await import('./collection-schedule.routes');
  const { errorHandler } = await import('../../middlewares/errorHandler');
  const { tokenService } = await import('../auth/token.service');

  const app = express();
  app.use('/fees', feeRouter);
  app.use('/fee-structure', feeStructureRouter);
  app.use('/collection-schedule', collectionScheduleRouter);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  get = async (path, role) => {
    const headers: Record<string, string> = {};
    if (role) {
      const payload = { userId: 'u1', email: 'u@test', role, schoolId: 's1', firstName: 'A', lastName: 'B' };
      headers.Authorization = `Bearer ${tokenService.generateAccessToken(payload as AccessTokenPayload)}`;
    }
    return (await fetch(`${base}${path}`, { headers })).status;
  };
}, 60_000);

afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

const FEE_READS = [
  '/fees',
  '/fees/f1',
  '/fees/student/st1',
  '/fees/outstanding',
  '/fees/summary',
  '/fees/payments/receipt/R-1',
  '/fees/payments/p1/receipt.pdf',
  '/fees/payments/p1/whatsapp-receipt',
];
const SETUP_READS = [
  '/fee-structure',
  '/fee-structure/template',
  '/fee-structure/discounts/student/st1',
  '/collection-schedule',
];

describe('fee read access', () => {
  it.each([...FEE_READS, ...SETUP_READS])('GET %s is staff-only', async (path) => {
    expect(await get(path)).toBe(401);
    for (const role of ['parent', 'driver', 'teacher']) {
      expect(await get(path, role), role).toBe(403);
    }
    for (const role of ['accountant', 'admin', 'principal', 'incharge']) {
      expect(await get(path, role), role).toBe(200);
    }
  });

  it.each(FEE_READS)('GET %s is open to reception', async (path) => {
    expect(await get(path, 'reception')).toBe(200);
  });
});
