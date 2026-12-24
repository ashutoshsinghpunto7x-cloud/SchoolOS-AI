import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthContext } from '../../lib/auth-context';

vi.mock('./leave-request.repository', () => ({ leaveRequestRepository: { findById: vi.fn(), markApproved: vi.fn() } }));
vi.mock('../notifications/notification.service', () => ({ notificationService: { sendToUser: vi.fn().mockResolvedValue(undefined), sendToApprovers: vi.fn() } }));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('../classes/class-teacher.model', () => ({ ClassTeacherAssignment: { find: vi.fn() } }));
vi.mock('../attendance/attendance.repository', () => ({ attendanceRepository: { todayString: () => '2026-12-25' } }));

import { leaveRequestRepository } from './leave-request.repository';
import { notificationService } from '../notifications/notification.service';
import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { leaveRequestService } from './leave-request.service';

const ctx = { userId: 'P1', schoolId: 'S1', role: 'principal', displayName: 'Meera' } as unknown as AuthContext;
const req = {
  _id: 'L1', schoolId: 'S1', teacherId: 'T1', teacherName: 'Anjali Sharma', requestedByUserId: 'U9', status: 'pending',
  dateFrom: '2026-12-24', dateTo: '2026-12-28', leaveType: 'casual', reason: 'x', createdAt: new Date(), updatedAt: new Date(),
};
const find = (rows: unknown[]) => ({ select: () => ({ lean: () => Promise.resolve(rows) }) });
afterEach(() => vi.clearAllMocks());

describe('approving a class teacher\'s leave', () => {
  it('asks the principal to arrange cover from today', async () => {
    vi.mocked(leaveRequestRepository.findById).mockResolvedValue(req as never);
    vi.mocked(leaveRequestRepository.markApproved).mockResolvedValue({ ...req, status: 'approved' } as never);
    vi.mocked(ClassTeacherAssignment.find).mockReturnValue(find([{ class: '6', section: 'A' }]) as never);
    const r = await leaveRequestService.approve('L1', ctx) as { coverNeeded?: { classes: string[]; dateFrom: string; actionPath: string } };
    expect(r.coverNeeded).toEqual({ classes: ['6-A'], dateFrom: '2026-12-25', dateTo: '2026-12-28', actionPath: '/timetable/substitutes?date=2026-12-25' });
    const calls = vi.mocked(notificationService.sendToUser).mock.calls.map((c) => c[0]);
    expect(calls.find((c) => c.recipientUserId === 'P1')).toMatchObject({ type: 'substitution', title: 'Arrange cover for 6-A' });
  });
  it('says nothing for a teacher with no class', async () => {
    vi.mocked(leaveRequestRepository.findById).mockResolvedValue(req as never);
    vi.mocked(leaveRequestRepository.markApproved).mockResolvedValue({ ...req, status: 'approved' } as never);
    vi.mocked(ClassTeacherAssignment.find).mockReturnValue(find([]) as never);
    const r = await leaveRequestService.approve('L1', ctx) as { coverNeeded?: unknown };
    expect(r.coverNeeded).toBeUndefined();
    expect(notificationService.sendToUser).toHaveBeenCalledTimes(1);
  });
});
