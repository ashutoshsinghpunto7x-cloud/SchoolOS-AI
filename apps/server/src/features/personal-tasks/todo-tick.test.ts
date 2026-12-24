import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../../lib/auth-context';

vi.mock('./todo-tick.model', () => ({ TodoTick: { findById: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn() } }));
vi.mock('./personal-task.model', () => ({ PersonalTask: {} }));

import { TodoTick } from './todo-tick.model';
import { personalTaskService } from './personal-task.service';

const ctx = { userId: 'U1', schoolId: 'S1', role: 'principal' } as unknown as AuthContext;
afterEach(() => vi.clearAllMocks());

describe('live to-do ticks', () => {
  it('reads one user\'s ticks for a list and day', async () => {
    vi.mocked(TodoTick.findById).mockReturnValue({ lean: () => Promise.resolve({ ids: ['cover', 'hide:tests'] }) } as never);
    const r = await personalTaskService.ticks('schoolos:principal:todo', '2026-12-25', ctx);
    expect(TodoTick.findById).toHaveBeenCalledWith('S1|U1|schoolos:principal:todo|2026-12-25');
    expect(r.ids).toEqual(['cover', 'hide:tests']);
  });

  it('ticks with $addToSet and unticks with $pull, owned by the caller', async () => {
    vi.mocked(TodoTick.findOneAndUpdate).mockResolvedValue({ ids: ['leave-1'] } as never);
    await personalTaskService.setTick({ list: 'schoolos:principal:todo', date: '2026-12-25', id: 'leave-1', done: true }, ctx);
    const [filter, update] = vi.mocked(TodoTick.findOneAndUpdate).mock.calls[0] as [Record<string, unknown>, Record<string, Record<string, unknown>>];
    expect(filter).toEqual({ _id: 'S1|U1|schoolos:principal:todo|2026-12-25' });
    expect(update.$addToSet).toEqual({ ids: 'leave-1' });
    expect(update.$setOnInsert).toMatchObject({ userId: 'U1', schoolId: 'S1' });
    await personalTaskService.setTick({ list: 'schoolos:principal:todo', date: '2026-12-25', id: 'leave-1', done: false }, ctx);
    expect((vi.mocked(TodoTick.findOneAndUpdate).mock.calls[1] as [unknown, Record<string, unknown>])[1].$pull).toEqual({ ids: 'leave-1' });
  });

  it.each([
    [{ list: 'x', date: '25-12-2026', id: 'a', done: true }],
    [{ list: '$where', date: '2026-12-25', id: 'a', done: true }],
    [{ list: 'x', date: '2026-12-25', id: { $gt: '' }, done: true }],
  ])('rejects bad input %#', async (body) => {
    await expect(personalTaskService.setTick(body, ctx)).rejects.toThrow();
    expect(TodoTick.findOneAndUpdate).not.toHaveBeenCalled();
  });
  it('rejects a bad list on read', async () => {
    await expect(personalTaskService.ticks({ $ne: 1 }, '2026-12-25', ctx)).rejects.toThrow(/invalid/i);
  });
});
