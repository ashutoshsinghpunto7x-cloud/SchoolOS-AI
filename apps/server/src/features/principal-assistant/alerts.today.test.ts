import { beforeEach, describe, expect, it, vi } from 'vitest';

// "What should I worry about today" must not miss a leave request that starts tomorrow just
// because it was sent today. (Holidays: see timetable/substitute.service.test.ts.)

const m = vi.hoisted(() => ({ cover: vi.fn(), leaves: vi.fn() }));
const none = vi.hoisted(() => ({ countDocuments: async () => 0 }));
vi.mock('../attendance/attendance.repository', () => ({ attendanceRepository: { todayString: () => '2026-12-25' } }));
vi.mock('../timetable/timetable.service', () => ({ timetableService: { getNeedsSubstitute: m.cover } }));
vi.mock('./principal-assistant.data', () => ({ principalAssistantData: { getStudentCounts: async () => ({ studentsTotal: 0 }) } }));
vi.mock('../leave-requests/leave-request.model', () => ({ LeaveRequest: { countDocuments: m.leaves } }));
vi.mock('../mock-tests/mock-test.model', () => ({ MockTest: none }));
vi.mock('../exams/exam.model', () => ({ Exam: { find: () => ({ select: () => ({ lean: async () => [] }) }) } }));
vi.mock('../facility-requests/facility-request.model', () => ({ FacilityRequest: none }));
vi.mock('../follow-ups/follow-up.model', () => ({ FollowUp: none }));
vi.mock('../inventory/inventory-item.model', () => ({ InventoryItem: none }));

import type { AuthContext } from '../../lib/auth-context';
import { getAttentionAlerts } from './alerts.data';

const ctx = { schoolId: 'S1' } as AuthContext;
const texts = async () => (await getAttentionAlerts(ctx)).alerts.map((a) => a.text);
beforeEach(() => { m.cover.mockResolvedValue([{}, {}]); m.leaves.mockResolvedValue(0); });

describe('today\'s alerts', () => {
  it('asks for substitutes when periods have no teacher', async () => {
    expect((await texts())[0]).toMatch(/^2 periods today have no teacher/);
  });
  it('names the check when it cannot be made', async () => {
    m.cover.mockRejectedValue(new Error('down'));
    expect((await getAttentionAlerts(ctx)).unchecked).toEqual(['periods without a teacher']);
  });
  it('shows a new leave request that starts tomorrow', async () => {
    m.cover.mockResolvedValue([]);
    m.leaves.mockImplementation(async (q: { dateFrom?: { $lte: string } }) => (q.dateFrom ? (q.dateFrom.$lte === '2026-12-26' ? 1 : 0) : 0));
    expect(await texts()).toEqual(['1 leave request for today or tomorrow still needs your decision.']);
  });
});
