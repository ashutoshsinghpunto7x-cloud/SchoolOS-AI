import type { StaffAttendanceStatus } from './staff-attendance.model';

const GUARD_DESIGNATION = /guard|security|watchman|chowkidar|gatekeeper/i;

/** Fixes reported less precisely than this (metres) are not trusted for an
 *  automatic check-in — indoor/cell-tower fixes can be off by a kilometre. */
export const MAX_GEO_ACCURACY_METERS = 150;

/** Great-circle distance in metres between two lat/lng points (haversine). */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Dot colour on the principal's live presence board.
 *  - arrived  (green):  checked in today (QR, manual, self or geofence)
 *  - expected (yellow): not in yet, but school hours haven't started
 *  - absent   (red):    marked absent, or still not in once school has started
 *  - on_leave (grey):   approved full-day leave covers today (unless they came in anyway)
 */
export type PresenceState = 'arrived' | 'expected' | 'absent' | 'on_leave';

export function presenceState(
  record: { status: StaffAttendanceStatus; checkIn?: unknown } | undefined,
  nowHHmm: string,
  startTime: string,
  onLeave = false,
): PresenceState {
  if (record?.checkIn && record.status !== 'absent') return 'arrived';
  if (onLeave) return 'on_leave';
  if (record?.status === 'absent') return 'absent';
  return nowHHmm < startTime ? 'expected' : 'absent';
}

/** Groups on the presence board. Helper staff = peons/cleaners, drivers and guards. */
export type PresenceGroup = 'teachers' | 'staff' | 'helpers';

export function presenceGroup(employeeRole: string, designation = ''): PresenceGroup {
  if (employeeRole === 'teacher' || employeeRole === 'principal' || employeeRole === 'vice_principal') return 'teachers';
  if (employeeRole === 'peon' || employeeRole === 'driver' || GUARD_DESIGNATION.test(designation)) return 'helpers';
  return 'staff';
}

export interface ShiftLike {
  key: string;
  name: string;
  startTime: string;
  lateAfter: string;
  halfDayAfter: string;
  endTime: string;
}

/** Which default shift an employee falls in when no explicit shiftKey is set. */
export function defaultShiftKey(employeeRole: string, designation = ''): string {
  if (GUARD_DESIGNATION.test(designation)) return 'guards';
  if (employeeRole === 'teacher' || employeeRole === 'principal' || employeeRole === 'vice_principal') return 'teachers';
  if (employeeRole === 'receptionist' || employeeRole === 'accountant' || employeeRole === 'librarian') return 'office';
  return 'helpers'; // peon, driver, other
}

/**
 * The working-hours window an employee follows today: their explicit
 * shiftKey if it still exists, else the default for their role, else the
 * school's legacy attendanceRules (so nothing breaks if shifts are edited).
 */
export function resolveShift(
  employee: { role: string; designation?: string; shiftKey?: string },
  shifts: ShiftLike[] | undefined,
  fallback: { startTime: string; lateAfter: string; halfDayAfter: string; schoolEndTime: string },
): ShiftLike {
  const list = shifts ?? [];
  const byKey = (k?: string) => (k ? list.find((s) => s.key === k) : undefined);
  return byKey(employee.shiftKey)
    ?? byKey(defaultShiftKey(employee.role, employee.designation))
    ?? { key: 'school', name: 'School hours', startTime: fallback.startTime, lateAfter: fallback.lateAfter, halfDayAfter: fallback.halfDayAfter, endTime: fallback.schoolEndTime };
}
