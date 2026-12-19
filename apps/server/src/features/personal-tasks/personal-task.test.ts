import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../../lib/auth-context';

vi.mock('./personal-task.model', () => ({
  PersonalTask: { find: vi.fn(), findById: vi.fn(), findOneAndUpdate: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn() },
}));
vi.mock('../notifications/push.sender', () => ({ sendPushToUsers: vi.fn().mockResolvedValue({ sent: 1, failed: 0 }) }));
vi.mock('../../lib/redis-lock', () => ({ withLeaderLock: vi.fn() }));

import { PersonalTask } from './personal-task.model';
import { sendPushToUsers } from '../notifications/push.sender';
import { personalTaskService } from './personal-task.service';
import { runPersonalTaskReminders } from './personal-task-reminder.job';

const ctx = { userId: 'U1', schoolId: 'S1', role: 'principal' } as unknown as AuthContext;
const lean = <T,>(v: T) => ({ lean: () => Promise.resolve(v), sort: () => ({ limit: () => ({ lean: () => Promise.resolve(v) }) }), limit: () => ({ lean: () => Promise.resolve(v) }) });
const id = '8f1c2d3e-aaaa-bbbb-cccc-1234567890ab';
const NOW = new Date('2026-12-19T06:00:00Z');

afterEach(() => vi.clearAllMocks());

describe('personalTaskService.upsert', () => {
  const doc = { _id: id, title: 'X', date: '2026-12-19', done: false, reminderDismissed: false, createdAt: NOW, updatedAt: NOW };

  it('creates a task owned by the caller with its reminder instant', async () => {
    vi.mocked(PersonalTask.findById).mockReturnValue(lean(null) as never);
    vi.mocked(PersonalTask.findOneAndUpdate).mockResolvedValue(doc as never);
    await personalTaskService.upsert(id, { title: 'Call Gupta', date: '2027-01-05', time: '15:30', dueAt: '2027-01-05T10:00:00.000Z' }, ctx);
    const [filter, update] = vi.mocked(PersonalTask.findOneAndUpdate).mock.calls[0] as [Record<string, unknown>, Record<string, Record<string, unknown>>];
    expect(filter).toEqual({ _id: id });
    expect(update.$setOnInsert).toMatchObject({ userId: 'U1', schoolId: 'S1' });
    expect(update.$set).toMatchObject({ title: 'Call Gupta', time: '15:30', reminderDismissed: false });
    expect(update.$unset).toMatchObject({ pushedAt: '', headsUpPushedAt: '' });
  });

  it("refuses someone else's task", async () => {
    vi.mocked(PersonalTask.findById).mockReturnValue(lean({ ...doc, userId: 'OTHER', schoolId: 'S1' }) as never);
    await expect(personalTaskService.upsert(id, { title: 'x', date: '2026-12-19' }, ctx)).rejects.toThrow(/not found/i);
    expect(PersonalTask.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('a new time rings again even if the old reminder was dismissed', async () => {
    vi.mocked(PersonalTask.findById).mockReturnValue(lean({ ...doc, userId: 'U1', schoolId: 'S1', time: '10:00', dueAt: new Date('2027-01-05T04:30:00Z'), reminderDismissed: true }) as never);
    vi.mocked(PersonalTask.findOneAndUpdate).mockResolvedValue(doc as never);
    await personalTaskService.upsert(id, { title: 'x', date: '2026-12-19', time: '10:10', dueAt: '2027-01-05T04:40:00.000Z', reminderDismissed: true }, ctx);
    const update = vi.mocked(PersonalTask.findOneAndUpdate).mock.calls[0][1] as Record<string, Record<string, unknown>>;
    expect(update.$set.reminderDismissed).toBe(false);
  });

  it('rejects bad ids and bad times', async () => {
    await expect(personalTaskService.upsert('../x', { title: 'x', date: '2026-12-19' }, ctx)).rejects.toThrow();
    await expect(personalTaskService.upsert(id, { title: 'x', date: '2026-12-19', time: '25:00' }, ctx)).rejects.toThrow();
  });
});

describe('runPersonalTaskReminders', () => {
  it('sends a heads-up and a due push once each, claiming first', async () => {
    const soon = { _id: 'a'.repeat(10), userId: 'U1', title: 'Parents meeting', time: '11:34', dueAt: new Date(NOW.getTime() + 4 * 60_000) };
    const due = { _id: 'b'.repeat(10), userId: 'U1', title: 'Call Gupta', time: '11:30', dueAt: new Date(NOW.getTime() - 30_000) };
    vi.mocked(PersonalTask.find).mockReturnValueOnce(lean([soon]) as never).mockReturnValueOnce(lean([due]) as never);
    vi.mocked(PersonalTask.updateOne).mockResolvedValue({ modifiedCount: 1 } as never);
    const res = await runPersonalTaskReminders(NOW);
    expect(res).toEqual({ headsUp: 1, due: 1 });
    const pushes = vi.mocked(sendPushToUsers).mock.calls.map((c) => c[0]);
    expect(pushes[0]).toMatchObject({ userIds: ['U1'], title: 'Coming up: Parents meeting', body: 'At 11:34 am · in 4 min', tag: `task:${soon._id}:soon` });
    expect(pushes[1]).toMatchObject({ title: 'Reminder: Call Gupta', body: 'Set for 11:30 am', tag: `task:${due._id}` });
  });

  it('skips a task another server instance already claimed', async () => {
    const due = { _id: 'c'.repeat(10), userId: 'U1', title: 'X', time: '11:30', dueAt: NOW };
    vi.mocked(PersonalTask.find).mockReturnValueOnce(lean([]) as never).mockReturnValueOnce(lean([due]) as never);
    vi.mocked(PersonalTask.updateOne).mockResolvedValue({ modifiedCount: 0 } as never);
    await runPersonalTaskReminders(NOW);
    expect(sendPushToUsers).not.toHaveBeenCalled();
  });
});
