import { beforeEach, describe, expect, it, vi } from 'vitest';

type Entry = { dayOfWeek: number; slotId: string; subjectName: string; teacherId: string; teacherName: string };
const db = vi.hoisted(() => ({ entries: [] as { dayOfWeek: number; slotId: string; subjectName: string; teacherId: string; teacherName: string }[], clash: null as null | { teacherId: string; slotId: string }, failOn: '' }));
const tt = () => ({ _id: 'T1', class: '6', section: 'A', entries: db.entries.map((e) => ({ ...e })) });
vi.mock('../timetable/timetable.repository', () => ({
  timetableRepository: {
    findByClassSectionAnyYear: async () => tt(),
    findConflictingTeacher: async (_s: string, _i: string, _d: number, slotId: string, teacherId: string) =>
      (db.clash && db.clash.teacherId === teacherId && db.clash.slotId === slotId ? { class: '8', section: 'A' } : null),
  },
}));
vi.mock('../timetable/timetable.period.repository', () => ({
  periodSlotRepository: { findAll: async () => [1, 2].map((n) => ({ _id: `s${n}`, name: `Period ${n}`, orderIndex: n, isBreak: false })) },
}));
vi.mock('../timetable/timetable.service', () => ({
  timetableService: {
    upsertEntry: vi.fn(async (_id: string, e: Entry) => {
      if (db.failOn === `${e.subjectName}>${e.slotId}`) { db.failOn = ''; throw new Error('database away'); }
      db.entries = [...db.entries.filter((x) => !(x.dayOfWeek === e.dayOfWeek && x.slotId === e.slotId)), { ...e }];
      return tt();
    }),
    removeEntry: vi.fn(async (_id: string, day: number, slotId: string) => {
      if (db.failOn === `remove>${slotId}`) { db.failOn = ''; throw new Error('database away'); }
      db.entries = db.entries.filter((x) => !(x.dayOfWeek === day && x.slotId === slotId));
      return tt();
    }),
  },
}));
vi.mock('./action-notify', () => ({ notifyTimetableMoved: vi.fn(async () => 2) }));

import { timetableMoveAction as move } from './actions/timetable-move.action';
import type { AuthContext } from '../../lib/auth-context';

const ctx = { schoolId: 'S1', userId: 'U1', role: 'principal' } as unknown as AuthContext;
const MONDAY = '2027-01-04';
const params = (over = {}) => move.paramsSchema.parse({ class: '6', section: 'A', fromPeriod: 1, toPeriod: 2, date: MONDAY, ...over });
const day = () => new Date(`${MONDAY}T00:00:00`).getDay();
const lesson = (slotId: string, subjectName: string) => ({ dayOfWeek: day(), slotId, subjectName, teacherId: `t-${subjectName}`, teacherName: `${subjectName} teacher` });
const now = () => db.entries.map((e) => `${e.slotId}:${e.subjectName}`).sort();

beforeEach(() => { db.entries = [lesson('s1', 'Maths'), lesson('s2', 'Hindi')]; db.clash = null; db.failOn = ''; });

describe('moving a period', () => {
  it('swaps the two lessons', async () => { await move.execute(ctx, params()); expect(now()).toEqual(['s1:Hindi', 's2:Maths']); });
  it('moves into an empty period', async () => { db.entries = [lesson('s1', 'Maths')]; await move.execute(ctx, params()); expect(now()).toEqual(['s2:Maths']); });
  it('says on the card that a teacher is busy then, and loses nothing when confirmed anyway', async () => {
    db.clash = { teacherId: 't-Maths', slotId: 's2' };
    const card = move.describePreview(await move.buildPreview(ctx, params()), params());
    expect(card.blocked).toMatch(/already teaching Class 8-A/);
    await expect(move.execute(ctx, params())).rejects.toThrow(/already teaching/);
    expect(now()).toEqual(['s1:Maths', 's2:Hindi']);
  });
  it('checks the teacher who has to make room, too', async () => {
    db.clash = { teacherId: 't-Hindi', slotId: 's1' };
    await expect(move.execute(ctx, params())).rejects.toThrow(/already teaching/);
    expect(now()).toEqual(['s1:Maths', 's2:Hindi']);
  });
  it.each(['Maths>s2', 'Hindi>s1'])('puts everything back when saving fails half way (%s)', async (at) => {
    db.failOn = at;
    await expect(move.execute(ctx, params())).rejects.toThrow('database away');
    expect(now()).toEqual(['s1:Maths', 's2:Hindi']);
  });
  it('puts everything back when the old place cannot be emptied', async () => {
    db.entries = [lesson('s1', 'Maths')]; db.failOn = 'remove>s1';
    await expect(move.execute(ctx, params())).rejects.toThrow('database away');
    expect(now()).toEqual(['s1:Maths']);
  });
  it('has nothing to do for the same period', async () => { await expect(move.execute(ctx, params({ toPeriod: 1 }))).rejects.toThrow(/nothing to move/); });
});
