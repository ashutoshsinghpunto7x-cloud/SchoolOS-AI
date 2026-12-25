import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../../lib/auth-context';

vi.mock('./attendance-reminder.job', () => ({ findUnmarkedClasses: vi.fn(), isNonSchoolDay: vi.fn(async () => false) }));
vi.mock('../teachers/teacher.repository', () => ({ teacherRepository: { findByIds: vi.fn() } }));
vi.mock('../users/user.repository', () => ({ userRepository: { findByEmails: vi.fn() } }));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('./attendance.repository', () => ({ attendanceRepository: { todayString: () => '2026-12-15' } }));
vi.mock('../staff-chat/staff-chat.model', () => ({ ChatMessage: { exists: vi.fn() } }));
vi.mock('../staff-chat/staff-chat.service', () => ({
  staffChatService: { sendUrgentDirect: vi.fn() },
  dmKey: (a: string, b: string) => `dm:${[a, b].sort().join(':')}`,
}));

import { remindUnmarkedAttendance, joinClasses } from './attendance-remind.service';
import { findUnmarkedClasses, isNonSchoolDay } from './attendance-reminder.job';
import { teacherRepository } from '../teachers/teacher.repository';
import { userRepository } from '../users/user.repository';
import { ChatMessage } from '../staff-chat/staff-chat.model';
import { staffChatService } from '../staff-chat/staff-chat.service';

const ctx = { userId: 'p'.repeat(24), role: 'principal', schoolId: 'S1', displayName: 'Meera' } as unknown as AuthContext;
const key = (c: string, s: string) => `${c.toLowerCase()}||${s.toLowerCase()}`;

function stubSchool() {
  vi.mocked(findUnmarkedClasses).mockResolvedValue({
    unmarked: [
      { class: '4', section: 'B' },
      { class: '6', section: 'A' },
      { class: '7', section: 'A' },
      { class: '9', section: 'A' },
    ],
    teacherByClass: new Map([
      [key('4', 'B'), 'T1'],
      [key('6', 'A'), 'T2'],
      [key('7', 'A'), 'T2'],
      // 9-A has no class teacher
    ]),
    markersByClass: new Map([
      [key('4', 'B'), ['T1']],
      [key('6', 'A'), ['T2']],
      [key('7', 'A'), ['T2']],
    ]),
    key,
  });
  vi.mocked(teacherRepository.findByIds).mockResolvedValue([
    { _id: 'T1', fullName: 'Rakesh Kumar', email: 'rakesh@fnic.in' },
    { _id: 'T2', fullName: 'Farah Khan', email: 'Farah@fnic.in' },
  ] as never);
  vi.mocked(userRepository.findByEmails).mockResolvedValue([
    { _id: 'U1', email: 'rakesh@fnic.in', schoolId: 'S1', role: 'teacher', status: 'active' },
    { _id: 'U2', email: 'farah@fnic.in', schoolId: 'S1', role: 'teacher', status: 'active' },
  ] as never);
}

beforeEach(() => {
  stubSchool();
  vi.mocked(ChatMessage.exists).mockResolvedValue(null as never);
  vi.mocked(staffChatService.sendUrgentDirect).mockResolvedValue({} as never);
});
afterEach(() => vi.clearAllMocks());

describe('joinClasses', () => {
  it('reads naturally', () => {
    expect(joinClasses(['6-A'])).toBe('6-A');
    expect(joinClasses(['6-A', '7-B'])).toBe('6-A and 7-B');
    expect(joinClasses(['6-A', '7-B', '8-C'])).toBe('6-A, 7-B and 8-C');
  });
});

describe('remindUnmarkedAttendance', () => {
  it('sends one high-priority chat per class teacher, only for their own unmarked classes', async () => {
    const res = await remindUnmarkedAttendance(ctx);
    const send = vi.mocked(staffChatService.sendUrgentDirect);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith('U1', expect.stringContaining('4-B'), ctx, { actionPath: '/teacher/attendance/4/B' });
    expect(send).toHaveBeenCalledWith('U2', expect.stringContaining('6-A and 7-A'), ctx, { actionPath: '/teacher/classes' });
    expect(res.reminded).toEqual([
      { teacherName: 'Rakesh Kumar', classes: ['4-B'] },
      { teacherName: 'Farah Khan', classes: ['6-A', '7-A'] },
    ]);
    expect(res.unmarked).toEqual(['4-B', '6-A', '7-A', '9-A']);
    expect(res.noTeacher).toEqual(['9-A']);
  });

  it('can target one class (tapped tile) with the principal\'s own words', async () => {
    const res = await remindUnmarkedAttendance(ctx, new Date(), { class: '6', section: 'a', message: 'Please mark 6-A now, inspection today.' });
    const send = vi.mocked(staffChatService.sendUrgentDirect);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('U2', 'Please mark 6-A now, inspection today.', ctx, { actionPath: '/teacher/attendance/6/A' });
    expect(res.reminded).toEqual([{ teacherName: 'Farah Khan', classes: ['6-A'] }]);
    expect(res.unmarked).toEqual(['6-A']);
  });

  it('reminds every section of a class, and only that class, when no section is given', async () => {
    const res = await remindUnmarkedAttendance(ctx, new Date(), { class: '6' });
    expect(res.unmarked).toEqual(['6-A']);
  });

  it('reports nothing unmarked when the targeted class is already marked', async () => {
    const res = await remindUnmarkedAttendance(ctx, new Date(), { class: '5', section: 'A' });
    expect(staffChatService.sendUrgentDirect).not.toHaveBeenCalled();
    expect(res.unmarked).toEqual([]);
  });

  it('also reminds the first-period substitute of a class that has no class teacher', async () => {
    const found = await vi.mocked(findUnmarkedClasses).getMockImplementation()?.('S1', 'd');
    vi.mocked(findUnmarkedClasses).mockResolvedValue({
      ...(found as Awaited<ReturnType<typeof findUnmarkedClasses>>),
      markersByClass: new Map([
        [key('4', 'B'), ['T1']], [key('6', 'A'), ['T2']], [key('7', 'A'), ['T2']], [key('9', 'A'), ['T1']],
      ]),
    });
    const res = await remindUnmarkedAttendance(ctx);
    expect(vi.mocked(staffChatService.sendUrgentDirect)).toHaveBeenCalledWith('U1', expect.stringContaining('4-B and 9-A'), ctx, { actionPath: '/teacher/classes' });
    expect(res.noTeacher).toEqual([]);
  });

  it('does not ping a teacher again within the cooldown', async () => {
    vi.mocked(ChatMessage.exists).mockImplementation(((q: { roomKey: string }) =>
      Promise.resolve(q.roomKey.includes('U1') ? { _id: 'x' } : null)) as never);
    const res = await remindUnmarkedAttendance(ctx);
    expect(staffChatService.sendUrgentDirect).toHaveBeenCalledTimes(1);
    expect(res.recentlyReminded).toEqual(['Rakesh Kumar']);
  });

  it('reports classes whose teacher has no active login instead of failing', async () => {
    vi.mocked(userRepository.findByEmails).mockResolvedValue([
      { _id: 'U2', email: 'farah@fnic.in', schoolId: 'S1', role: 'teacher', status: 'inactive' },
    ] as never);
    const res = await remindUnmarkedAttendance(ctx);
    expect(staffChatService.sendUrgentDirect).toHaveBeenCalledTimes(0);
    expect(res.noTeacher.sort()).toEqual(['4-B', '6-A', '7-A', '9-A']);
  });

  it('does nothing when every class is marked', async () => {
    vi.mocked(findUnmarkedClasses).mockResolvedValue({ unmarked: [], teacherByClass: new Map(), markersByClass: new Map(), key });
    vi.mocked(teacherRepository.findByIds).mockResolvedValue([] as never);
    const res = await remindUnmarkedAttendance(ctx);
    expect(res).toMatchObject({ unmarked: [], reminded: [], noTeacher: [] });
    expect(staffChatService.sendUrgentDirect).not.toHaveBeenCalled();
  });

  it('pings nobody on a Sunday or school holiday (A3)', async () => {
    vi.mocked(isNonSchoolDay).mockResolvedValueOnce(true);
    const res = await remindUnmarkedAttendance(ctx);
    expect(res).toMatchObject({ unmarked: [], reminded: [], nonSchoolDay: true });
    expect(staffChatService.sendUrgentDirect).not.toHaveBeenCalled();
  });
});
