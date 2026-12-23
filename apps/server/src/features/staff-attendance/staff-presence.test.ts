import { afterEach, describe, expect, it, vi } from 'vitest';
import { distanceMeters, isInsideFence, presenceGroup, presenceState, resolveShift, defaultShiftKey } from './staff-presence';
import { statusForCheckIn } from './staff-attendance.service';
import { staffAttendanceService } from './staff-attendance.service';
import { staffAttendanceRepository } from './staff-attendance.repository';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import type { AuthContext } from '../../lib/auth-context';

// employee.service reads required env secrets at import time; these tests
// stub the caller's employee lookup directly, so the module isn't needed.
vi.mock('../employees/employee.service', () => ({ employeeService: {} }));

const SCHOOL = { lat: 26.8833, lng: 80.9637 };
const ctx = { userId: 'u1', schoolId: 'S1', role: 'teacher', displayName: 'T' } as unknown as AuthContext;

const RULES = { startTime: '09:00', lateAfter: '09:10', halfDayAfter: '09:30', schoolEndTime: '23:59' };
const SHIFTS = [
  { key: 'teachers', name: 'Teachers', startTime: '07:30', lateAfter: '08:00', halfDayAfter: '09:30', endTime: '15:00' },
  { key: 'sports', name: 'After-school sports', startTime: '13:30', lateAfter: '13:45', halfDayAfter: '14:30', endTime: '18:00' },
  { key: 'guards', name: 'Security guards', startTime: '06:30', lateAfter: '06:45', halfDayAfter: '08:00', endTime: '20:00' },
  { key: 'helpers', name: 'Helper staff', startTime: '07:00', lateAfter: '07:15', halfDayAfter: '08:30', endTime: '15:30' },
  { key: 'office', name: 'Office staff', startTime: '08:30', lateAfter: '08:45', halfDayAfter: '10:00', endTime: '16:30' },
];

function stubSettings(geofence: Record<string, unknown>, endTime = '23:59') {
  vi.spyOn(schoolSettingsService, 'getSettings').mockResolvedValue({
    geofence,
    attendanceRules: RULES,
    staffShifts: SHIFTS.map((s) => ({ ...s, endTime })),
  } as never);
}
const stubTeacher = () =>
  vi.spyOn(staffAttendanceService, 'ownEmployee').mockResolvedValue({ employeeId: 'EMP-1', role: 'teacher', designation: 'TGT' } as never);

afterEach(() => vi.restoreAllMocks());

describe('distanceMeters', () => {
  it('is zero for the same point', () => {
    expect(distanceMeters(SCHOOL.lat, SCHOOL.lng, SCHOOL.lat, SCHOOL.lng)).toBe(0);
  });

  it('measures ~111 m for 0.001° of latitude', () => {
    const d = distanceMeters(SCHOOL.lat, SCHOOL.lng, SCHOOL.lat + 0.001, SCHOOL.lng);
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });
});

describe('presenceState', () => {
  it('is green once checked in, regardless of time', () => {
    expect(presenceState({ status: 'late', checkIn: {} }, '11:00', '09:00')).toBe('arrived');
  });

  it('is yellow before school starts with no check-in', () => {
    expect(presenceState(undefined, '08:15', '09:00')).toBe('expected');
  });

  it('is red after school starts with no check-in', () => {
    expect(presenceState(undefined, '09:00', '09:00')).toBe('absent');
  });

  it('is red when marked absent, even before start', () => {
    expect(presenceState({ status: 'absent' }, '07:00', '09:00')).toBe('absent');
  });

  it('is grey (on leave) for approved leave, before or after start', () => {
    expect(presenceState(undefined, '07:00', '09:00', true)).toBe('on_leave');
    expect(presenceState(undefined, '11:00', '09:00', true)).toBe('on_leave');
    expect(presenceState({ status: 'absent' }, '11:00', '09:00', true)).toBe('on_leave');
  });

  it('is green when someone on leave checks in anyway', () => {
    expect(presenceState({ status: 'present', checkIn: {} }, '08:00', '09:00', true)).toBe('arrived');
  });
});

describe('presenceGroup', () => {
  it('groups by employee role', () => {
    expect(presenceGroup('teacher')).toBe('teachers');
    expect(presenceGroup('vice_principal')).toBe('teachers');
    expect(presenceGroup('peon')).toBe('helpers');
    expect(presenceGroup('driver')).toBe('helpers');
    expect(presenceGroup('accountant')).toBe('staff');
    expect(presenceGroup('other', 'Security Guard')).toBe('helpers');
  });
});

describe('shifts', () => {
  it('defaults by role, and guards by designation', () => {
    expect(defaultShiftKey('teacher')).toBe('teachers');
    expect(defaultShiftKey('peon')).toBe('helpers');
    expect(defaultShiftKey('other', 'Gate Guard')).toBe('guards');
    expect(defaultShiftKey('accountant')).toBe('office');
  });

  it('honours an explicit shift (after-school sports teacher)', () => {
    expect(resolveShift({ role: 'teacher', shiftKey: 'sports' }, SHIFTS, RULES).key).toBe('sports');
  });

  it('falls back to the role default when the assigned shift was deleted', () => {
    expect(resolveShift({ role: 'teacher', shiftKey: 'gone' }, SHIFTS, RULES).key).toBe('teachers');
  });

  it('falls back to school attendance rules when no shifts exist', () => {
    expect(resolveShift({ role: 'teacher' }, [], RULES)).toMatchObject({ startTime: '09:00', endTime: '23:59' });
  });

  it('a sports teacher is yellow at 9 am, red after 13:30 without check-in', () => {
    const sports = resolveShift({ role: 'teacher', shiftKey: 'sports' }, SHIFTS, RULES);
    expect(presenceState(undefined, '09:00', sports.startTime)).toBe('expected');
    expect(presenceState(undefined, '13:31', sports.startTime)).toBe('absent');
  });

  it('marks late / half day against the shift, not school hours', () => {
    const at = (hhmm: string) => new Date(`2026-12-15T${hhmm}:00+05:30`);
    const teachers = SHIFTS[0];
    expect(statusForCheckIn(at('07:55'), teachers)).toBe('present');
    expect(statusForCheckIn(at('08:20'), teachers)).toBe('late');
    expect(statusForCheckIn(at('09:45'), teachers)).toBe('half_day');
  });
});

describe('geoCheckIn', () => {
  const at = (dLat: number, accuracy = 20) => ({ latitude: SCHOOL.lat + dLat, longitude: SCHOOL.lng, accuracy });

  it('rejects when the school location is not set up', async () => {
    stubSettings({ enabled: false, radiusMeters: 150 });
    await expect(staffAttendanceService.geoCheckIn(at(0), ctx)).rejects.toThrow(/not set up/);
  });

  it('rejects imprecise fixes', async () => {
    stubTeacher();
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    await expect(staffAttendanceService.geoCheckIn(at(0, 900), ctx)).rejects.toThrow(/imprecise/);
  });

  it('does not check in from outside the radius', async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    stubTeacher();
    const punch = vi.spyOn(staffAttendanceService, 'punch');
    const res = await staffAttendanceService.geoCheckIn(at(0.01), ctx); // ~1.1 km away
    expect(res.inside).toBe(false);
    expect(punch).not.toHaveBeenCalled();
  });

  it('checks in inside the radius and records the location', async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    stubTeacher();
    vi.spyOn(staffAttendanceRepository, 'findForEmployeeOnDate').mockResolvedValue(null);
    const punch = vi.spyOn(staffAttendanceService, 'punch').mockResolvedValue({ action: 'check_in', record: {} } as never);

    const res = await staffAttendanceService.geoCheckIn(at(0.0005), ctx); // ~55 m
    expect(res).toMatchObject({ inside: true, action: 'check_in' });
    expect(punch).toHaveBeenCalledWith(
      expect.anything(), ctx, 'geofence',
      expect.objectContaining({ accuracyMeters: 20, distanceMeters: expect.any(Number) }),
    );
  });

  it('never overrides an existing check-in or an absent mark', async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    stubTeacher();
    vi.spyOn(staffAttendanceRepository, 'findForEmployeeOnDate').mockResolvedValue({ status: 'absent' } as never);
    const punch = vi.spyOn(staffAttendanceService, 'punch');

    const res = await staffAttendanceService.geoCheckIn(at(0), ctx);
    expect(res.action).toBe('already_marked');
    expect(punch).not.toHaveBeenCalled();
  });

  it("rejects after the employee's own shift has ended", async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 }, '00:00');
    stubTeacher();
    await expect(staffAttendanceService.geoCheckIn(at(0), ctx)).rejects.toThrow(/Teachers\) are over for today/);
  });
});

describe('isInsideFence', () => {
  it('accepts a precise fix inside the radius', () => {
    expect(isInsideFence(100, 20, 150)).toBe(true);
  });
  it('rejects a loose fix near the edge (the phone may be well outside)', () => {
    expect(isInsideFence(140, 150, 150)).toBe(false);
  });
  it('accepts a loose fix near the middle of campus', () => {
    expect(isInsideFence(30, 120, 150)).toBe(true);
  });
});

describe('selfPunch (Check In button)', () => {
  const at = (dLat: number, accuracy = 20) => ({ latitude: SCHOOL.lat + dLat, longitude: SCHOOL.lng, accuracy });

  it('works without a location when the geofence is off', async () => {
    stubSettings({ enabled: false, radiusMeters: 150 });
    stubTeacher();
    const punch = vi.spyOn(staffAttendanceService, 'punch').mockResolvedValue({ action: 'check_in', record: {} } as never);
    await staffAttendanceService.selfPunch(ctx, {});
    expect(punch).toHaveBeenCalledWith(expect.anything(), ctx, 'self');
  });

  it('needs the device location while the geofence is on', async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    stubTeacher();
    const punch = vi.spyOn(staffAttendanceService, 'punch');
    await expect(staffAttendanceService.selfPunch(ctx, {})).rejects.toThrow(/Allow location access/);
    expect(punch).not.toHaveBeenCalled();
  });

  it('refuses a tap from home', async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    stubTeacher();
    const punch = vi.spyOn(staffAttendanceService, 'punch');
    await expect(staffAttendanceService.selfPunch(ctx, at(0.01))).rejects.toThrow(/from school/);
    expect(punch).not.toHaveBeenCalled();
  });

  it('records the location on a tap from campus', async () => {
    stubSettings({ enabled: true, latitude: SCHOOL.lat, longitude: SCHOOL.lng, radiusMeters: 150 });
    stubTeacher();
    const punch = vi.spyOn(staffAttendanceService, 'punch').mockResolvedValue({ action: 'check_out', record: {} } as never);
    await staffAttendanceService.selfPunch(ctx, at(0.0003));
    expect(punch).toHaveBeenCalledWith(expect.anything(), ctx, 'self', expect.objectContaining({ accuracyMeters: 20 }));
  });
});
