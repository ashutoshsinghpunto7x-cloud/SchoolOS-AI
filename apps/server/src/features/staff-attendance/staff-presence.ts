import type { StaffAttendanceStatus } from './staff-attendance.model';

const GUARD_DESIGNATION = /guard|security|watchman|chowkidar|gatekeeper/i;

/** Fixes reported less precisely than this (metres) are not trusted for an
 *  automatic check-in — indoor/cell-tower fixes can be off by a kilometre. */
export const MAX_GEO_ACCURACY_METERS = 150;

/**
 * Is a reported position on campus? A phone reports where it thinks it is plus
 * how unsure it is (the accuracy radius). Requiring the whole uncertainty circle
 * inside the fence rejects honest indoor fixes; ignoring it lets a ±150 m fix
 * from 140 m out pass even though the phone may be ~290 m away. The middle
 * ground: at least half the uncertainty must still fit inside the radius.
 */
export function isInsideFence(distance: number, accuracy: number, radiusMeters: number): boolean {
  return distance + accuracy / 2 <= radiusMeters;
}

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

// ── Monthly register ──────────────────────────────────────────────────────────

/** One day in the monthly staff register.
 *  P present · L late · H half day · A absent · LV approved leave ·
 *  OFF Sunday/holiday · '' not tracked (before tracking began for this
 *  person, today before a punch, or a future day). */
export type RegisterMark = 'P' | 'L' | 'H' | 'A' | 'LV' | 'OFF' | '';

export interface RegisterTotals {
  present: number;
  late: number;
  halfDay: number;
  absent: number;
  leave: number;
  /** School days so far this month (today included once it has a mark). */
  workingDays: number;
  /** Attendance %: present + late + half a day per half day, over working days less leave. */
  attendancePct: number | null;
}

/**
 * One employee's row for the month. A school day in the past with no punch and
 * no approved leave is absent; today without a punch stays blank, since the
 * day is not over. A punch on a holiday still counts. Pure, for tests.
 */
export function registerRow(
  days: Array<{ date: string; schoolDay: boolean }>,
  today: string,
  recordByDate: Map<string, { status: StaffAttendanceStatus; checkIn?: unknown }>,
  leaveDates: Set<string>,
  /** First day attendance counts for this person: the later of their joining
   *  day and the school's first staff check-in. Earlier days are not tracked,
   *  never absent. Undefined: nothing is tracked yet except actual punches. */
  trackFrom?: string,
): { marks: Record<string, RegisterMark>; totals: RegisterTotals } {
  const marks: Record<string, RegisterMark> = {};
  const t: RegisterTotals = { present: 0, late: 0, halfDay: 0, absent: 0, leave: 0, workingDays: 0, attendancePct: null };
  for (const d of days) {
    const rec = recordByDate.get(d.date);
    let m: RegisterMark;
    if (rec && (rec.checkIn || rec.status === 'absent')) {
      m = rec.status === 'late' ? 'L' : rec.status === 'half_day' ? 'H' : rec.status === 'absent' ? (leaveDates.has(d.date) ? 'LV' : 'A') : 'P';
    } else if (d.date > today || !trackFrom || d.date < trackFrom) m = '';
    else if (leaveDates.has(d.date) && d.schoolDay) m = 'LV';
    else if (!d.schoolDay) m = 'OFF';
    else m = d.date === today ? '' : 'A';
    marks[d.date] = m;
    if (m === 'P') t.present++;
    else if (m === 'L') t.late++;
    else if (m === 'H') t.halfDay++;
    else if (m === 'A') t.absent++;
    else if (m === 'LV') t.leave++;
    if (m && m !== 'OFF') t.workingDays++;
  }
  const base = t.workingDays - t.leave;
  t.attendancePct = base > 0 ? Math.round(((t.present + t.late + t.halfDay / 2) / base) * 1000) / 10 : null;
  return { marks, totals: t };
}
