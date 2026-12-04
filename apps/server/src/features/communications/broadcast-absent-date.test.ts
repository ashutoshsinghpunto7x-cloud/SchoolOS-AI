import { afterEach, describe, expect, it, vi } from 'vitest';
import { communicationService } from './communication.service';
import { Attendance } from '../attendance/attendance.model';
import { Student } from '../students/student.model';

// Stubs the two reads, so no database is needed.
const askedDate = async (now: string) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  const attendance = vi.spyOn(Attendance, 'find').mockReturnValue({
    select: () => ({ lean: async () => [] }),
  } as never);
  vi.spyOn(Student, 'find').mockReturnValue({ lean: async () => [] } as never);
  await communicationService.resolveBroadcastStudents('SCHOOL', 'absent_today');
  const [filter] = attendance.mock.calls[0] as unknown as [{ date: string }];
  return filter.date;
};

describe('absent-today parent broadcast', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('uses the India date before 05:30, when UTC is still on the day before', async () => {
    // 00:30 IST on 5 December
    expect(await askedDate('2026-12-04T19:00:00Z')).toBe('2026-12-05');
  });

  it('uses the same date during school hours', async () => {
    // 10:00 IST on 5 December
    expect(await askedDate('2026-12-05T04:30:00Z')).toBe('2026-12-05');
  });
});
