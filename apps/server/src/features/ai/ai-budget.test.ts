import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiBudgetDay, AiLimit, aiBudget, aiLimits, todayIST } from './ai-budget';

// The database is a stand-in that keeps the one promise the limit rests on: an update whose
// condition does not match an existing record fails as a duplicate, in one step.
type Day = Record<string, number>;
const days = new Map<string, Day>();
let limit = 0.5;
const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
const settled = () => new Promise((r) => setTimeout(r, 30));
const today = (school = 'S1'): Day => days.get(`${school}|${todayIST()}`) ?? {};

beforeEach(() => {
  days.clear(); limit = 0.5; aiLimits.clearCache();
  vi.spyOn(AiLimit, 'find').mockReturnValue({ lean: async () => [{ schoolId: '*', dailyUsd: limit }] } as never);
  vi.spyOn(AiBudgetDay, 'findById').mockImplementation(((id: string) => ({ lean: async () => (days.has(id) ? { ...days.get(id) } : null) })) as never);
  vi.spyOn(AiBudgetDay, 'updateOne').mockImplementation((async (where: { _id: string; spentUsd?: { $lt: number } }, change: { $inc: Day }, opts?: { upsert?: boolean }) => {
    await tick();
    const day = days.get(where._id);
    if (day && where.spentUsd && !(day.spentUsd < where.spentUsd.$lt)) throw Object.assign(new Error('duplicate'), { code: 11000 });
    if (!day && !opts?.upsert) return;
    const next = day ?? { spentUsd: 0 };
    for (const [k, v] of Object.entries(change.$inc)) next[k] = (next[k] ?? 0) + v;
    days.set(where._id, next);
  }) as never);
});

/** A question of several AI calls. Returns what it really spent and whether it finished. */
let paid = 0;
const call = async (cost: number, most: number) => { const ended = await aiBudget.admit(most); try { await tick(); paid += cost; aiBudget.charge(cost); } finally { ended(); } };
const ask = (cost: number, most: number, calls: number, school = 'S1') => aiBudget.run(school, async () => {
  aiBudget.tier('hard');
  for (let i = 0; i < calls; i++) await call(cost, most);
}).then(() => 'done', (e: Error) => e.name);
beforeEach(() => { paid = 0; });

describe('many people asking at the same second', () => {
  it.each([[0.015, 0.025, 2], [0.006, 0.026, 4], [0.025, 0.025, 1]])('never spends past the limit by more than one call (%d each, at most %d, %d calls)', async (cost, most, calls) => {
    const out = await Promise.all(Array.from({ length: 200 }, () => ask(cost, most, calls)));
    await settled();
    expect(paid).toBeLessThanOrEqual(limit + 0.05);
    // Nobody is turned away while there is money left, and nobody let in is stopped halfway.
    expect(paid).toBeGreaterThanOrEqual(limit - 1e-9);
    expect(new Set(out)).toEqual(new Set(['done', 'AiLimitError']));
    expect(paid).toBeCloseTo(out.filter((x) => x === 'done').length * cost * calls, 9);
    expect(today().spentUsd).toBeCloseTo(paid, 9);
    expect(today().heldUsd).toBeCloseTo(0, 9);
  });

  it('stays bounded even when every question costs far more than was set aside', async () => {
    await Promise.all(Array.from({ length: 200 }, () => ask(0.03, 0.03, 5)));
    await settled();
    expect(paid).toBeLessThanOrEqual(limit + 0.05);
    expect(today().spentUsd).toBeCloseTo(paid, 9);
  });

  it('holds for calls made side by side inside one question', async () => {
    limit = 0.05;
    await aiBudget.run('S1', () => Promise.allSettled(Array.from({ length: 20 }, () => call(0.01, 0.01))));
    await settled();
    expect(paid).toBeLessThanOrEqual(0.06 + 1e-9);
    expect(today().heldUsd).toBeCloseTo(0, 9);
    expect(today().spentUsd).toBeCloseTo(paid, 9);
  });
});

describe('one after another', () => {
  it('stops at the limit, and gives back what was not used', async () => {
    const out: string[] = [];
    for (let i = 0; i < 25; i++) { out.push(await ask(0.015, 0.025, 2)); await settled(); }
    expect(out.filter((x) => x === 'done').length).toBeGreaterThanOrEqual(16);
    expect(out.at(-1)).toBe('AiLimitError');
    expect(paid).toBeLessThanOrEqual(limit + 0.05);
    expect(today().spentUsd).toBeCloseTo(paid, 9);
    expect(today().refused).toBeGreaterThan(0);
  });

  it('keeps schools apart, and 0 means off', async () => {
    limit = 0.02;
    await ask(0.03, 0.03, 1); await settled();
    expect(await ask(0.01, 0.01, 1)).toBe('AiLimitError');
    expect(await ask(0.01, 0.01, 1, 'S2')).toBe('done');
    limit = 0; aiLimits.clearCache();
    expect(await ask(0.01, 0.01, 1, 'S3')).toBe('AiLimitError');
  });

  it('stops one runaway question', async () => {
    limit = 5;
    expect(await ask(0.03, 0.03, 50)).toBe('AiQuestionCapError');
    expect(paid).toBeLessThanOrEqual(0.23);
  });
});

describe('when something goes wrong', () => {
  it('a failed call costs nothing and its amount goes back', async () => {
    await aiBudget.run('S1', async () => { const ended = await aiBudget.admit(0.02); ended(); });
    await settled();
    expect(today().spentUsd).toBeCloseTo(0, 9);
  });

  it('a call that ends after its question is still counted', async () => {
    let late: Promise<void> = Promise.resolve();
    await aiBudget.run('S1', async () => { late = (async () => { const ended = await aiBudget.admit(0.02); await settled(); aiBudget.charge(0.012); ended(); })(); await tick(); await tick(); });
    await late; await settled();
    expect(today().heldUsd).toBeCloseTo(0, 9);
    expect(today().spentUsd).toBeCloseTo(0.012, 9);
  });

  it('spends nothing if the limit cannot be read', async () => {
    vi.spyOn(AiLimit, 'find').mockReturnValue({ lean: async () => { throw new Error('database down'); } } as never);
    expect(await ask(0.01, 0.01, 1)).toBe('Error');
    expect(paid).toBe(0);
  });
});

it('questions answered without AI are free and never limited', async () => {
  limit = 0;
  expect(await aiBudget.run('S1', async () => 'hello')).toBe('hello');
  await settled();
  expect(today()).toMatchObject({ free: 1, refused: 0, questions: 0, spentUsd: 0 });
});
