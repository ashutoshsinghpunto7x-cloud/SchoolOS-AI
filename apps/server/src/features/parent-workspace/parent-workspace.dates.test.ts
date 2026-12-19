import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parentWorkspaceService } from './parent-workspace.service';
import { studentRepository } from '../students/student.repository';
import { attendanceRepository } from '../attendance/attendance.repository';
import { feeRepository } from '../fees/fee.repository';
import { marksRepository } from '../marks/marks.repository';
import { timetableRepository } from '../timetable/timetable.repository';
import { periodSlotRepository } from '../timetable/timetable.period.repository';
import { eventRepository } from '../events/event.repository';
import { schoolPostService } from '../school-posts/school-post.service';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { translationService } from '../translations/translation.service';
import { HomeworkDone } from './homework-done.model';
import { Attendance } from '../attendance/attendance.model';
import { getAttendanceAnalytics } from '../reports/reports.repository';
import { AuthContext } from '../../lib/auth-context';

// Every read is stubbed, so no database is needed. The server clock is UTC in
// production; these check that "today" and "now" are India's.

const ctx = { schoolId: 'SCHOOL', userId: 'parent-1', displayName: 'Parent' } as AuthContext;
const never = <T>(v: T) => v as never;

const stubWorkspace = () => {
  const student = { _id: 'child-1', fullName: 'Asha Rao', class: '6', section: 'A' };
  vi.spyOn(parentWorkspaceService, 'getLinkedStudentIds').mockResolvedValue(['child-1']);
  vi.spyOn(studentRepository, 'findById').mockResolvedValue(never(student));
  const summary = vi.spyOn(attendanceRepository, 'getSummary').mockResolvedValue(never({ attendanceRate: 90 }));
  const onDate = vi.spyOn(attendanceRepository, 'findByStudentAndDate')
    // marked at 08:17 IST
    .mockResolvedValue(never({ status: 'present', markedAt: new Date('2026-12-07T02:47:00Z') }));
  vi.spyOn(feeRepository, 'findByStudent').mockResolvedValue(never([]));
  vi.spyOn(marksRepository, 'findAll').mockResolvedValue(never({ records: [] }));
  vi.spyOn(eventRepository, 'findUpcoming').mockResolvedValue(never([]));
  vi.spyOn(timetableRepository, 'findByClassSectionAnyYear').mockResolvedValue(never({
    // 7 December 2026 is a Monday
    entries: [{ dayOfWeek: 1, slotId: 'p2', subjectName: 'Maths' }, { dayOfWeek: 7, slotId: 'p2', subjectName: 'Sunday class' }],
  }));
  vi.spyOn(periodSlotRepository, 'findAll').mockResolvedValue(never([{ _id: 'p2', startTime: '09:00', endTime: '09:45' }]));
  vi.spyOn(schoolPostService, 'listForClass').mockResolvedValue(never([]));
  vi.spyOn(schoolSettingsService, 'getSettings').mockResolvedValue(never({ schoolName: 'Test School' }));
  vi.spyOn(translationService, 'hindiNames').mockResolvedValue((n) => n);
  vi.spyOn(translationService, 'hindiLabels').mockResolvedValue((l) => l);
  vi.spyOn(HomeworkDone, 'find').mockReturnValue(never({ select: () => ({ lean: async () => [] }) }));
  return { summary, onDate };
};

describe('India dates and times for parents and the attendance report', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reads today's attendance by the India date just after midnight", async () => {
    vi.setSystemTime(new Date('2026-12-31T19:00:00Z')); // 00:30 IST, 1 January 2027
    const { summary, onDate } = stubWorkspace();
    await parentWorkspaceService.getWorkspace(ctx);
    expect(onDate).toHaveBeenCalledWith('SCHOOL', 'child-1', '2027-01-01');
    expect(summary.mock.calls[0][1]).toMatchObject({ dateFrom: '2026-04-01', dateTo: '2027-01-01' });
  });

  it('marks the period running now in India, and shows check-in time in IST', async () => {
    vi.setSystemTime(new Date('2026-12-07T03:45:00Z')); // Monday 09:15 IST
    stubWorkspace();
    const bundle = await parentWorkspaceService.getWorkspace(ctx);
    expect(bundle.schedule).toEqual([expect.objectContaining({ subject: 'Maths', isCurrent: true, isDone: false })]);
    expect(bundle.children[0].markedAt).toMatch(/^8:17\sAM$/);
  });

  it('says "not marked" instead of absent before the teacher takes attendance', async () => {
    vi.setSystemTime(new Date('2026-12-07T02:00:00Z'));
    const { onDate } = stubWorkspace();
    onDate.mockResolvedValue(null);
    const bundle = await parentWorkspaceService.getWorkspace(ctx);
    expect(bundle.children[0].status).toBe('not_marked');
  });

  it('asks only for fees due by the end of this month', async () => {
    vi.setSystemTime(new Date('2026-12-07T03:45:00Z'));
    stubWorkspace();
    const fee = (balance: number, dueDate: string, status = 'pending') => ({ studentId: 'child-1', balance, dueDate: new Date(dueDate), status });
    vi.spyOn(feeRepository, 'findByStudent').mockResolvedValue(never([
      fee(4000, '2026-11-10', 'overdue'), fee(4000, '2026-12-24'), fee(4000, '2027-01-10'), fee(500, '2026-10-10', 'waived'),
    ]));
    const { fees } = await parentWorkspaceService.getWorkspace(ctx);
    expect(fees).toEqual({ total: 8000, childIds: ['child-1'], dueDate: '2026-11-10', overdue: true });
  });

  it('opens the attendance screen on the India month', async () => {
    vi.setSystemTime(new Date('2026-11-30T19:00:00Z')); // 00:30 IST, 1 December
    stubWorkspace();
    vi.spyOn(attendanceRepository, 'findByStudent').mockResolvedValue(never({ records: [] }));
    const result = await parentWorkspaceService.getAttendance(ctx, 'child-1');
    expect(result.month).toBe('2026-12');
  });

  it('ends the default attendance report window on the India date', async () => {
    vi.setSystemTime(new Date('2026-12-04T19:00:00Z')); // 00:30 IST, 5 December
    const aggregate = vi.spyOn(Attendance, 'aggregate').mockResolvedValue(never([]));
    await getAttendanceAnalytics('SCHOOL', {});
    const [pipeline] = aggregate.mock.calls[0] as unknown as [[{ $match: { date: unknown } }]];
    expect(pipeline[0].$match.date).toEqual({ $gte: '2026-11-06', $lte: '2026-12-05' });
  });
});
