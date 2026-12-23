import { staffAttendanceRepository } from './staff-attendance.repository';
import { registerQuerySchema, scanQrSchema, employeeHistoryQuerySchema, manualMarkSchema, geoCheckInSchema, selfPunchSchema, assignShiftSchema } from './staff-attendance.validation';
import { distanceMeters, isInsideFence, presenceGroup, presenceState, registerRow, RegisterMark, RegisterTotals, resolveShift, MAX_GEO_ACCURACY_METERS, PresenceGroup, PresenceState, ShiftLike } from './staff-presence';
import { IStaffAttendanceRecord, IStaffAttendancePunchLocation, StaffAttendanceStatus } from './staff-attendance.model';
import { employeeService } from '../employees/employee.service';
import { employeeRepository } from '../employees/employee.repository';
import { IEmployee } from '../employees/employee.model';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';

export type ScanAction = 'check_in' | 'check_out' | 'already_marked';

export interface EmployeeSummary {
  photoUrl?: string;
  fullName: string;
  department?: string;
  designation: string;
}

export interface ScanResult {
  action: ScanAction;
  record: IStaffAttendanceRecord;
  employee: EmployeeSummary;
}

export interface GeoCheckInResult {
  /** True when the reported position is inside the school geofence. */
  inside: boolean;
  distanceMeters: number;
  radiusMeters: number;
  /** Set only when inside: 'check_in' the first time, 'already_marked' after. */
  action?: ScanAction;
  record?: IStaffAttendanceRecord;
}

export interface StaffPresenceEntry {
  employeeId: string;
  fullName: string;
  designation: string;
  role: string;
  group: PresenceGroup;
  photoUrl?: string;
  avatarPreset?: string;
  state: PresenceState;
  shiftKey: string;
  shiftName: string;
  shiftStart: string;
  shiftEnd: string;
  /** True when the principal set this shift by hand (vs. the role default). */
  shiftAssigned: boolean;
  status?: StaffAttendanceStatus;
  checkInTime?: Date;
  /** How they were checked in: 'geofence', 'self', 'manual', 'web' (QR)… */
  via?: string;
}

export interface StaffPresenceBoard {
  date: string;
  now: string;
  startTime: string;
  schoolEndTime: string;
  geofenceEnabled: boolean;
  counts: Record<PresenceState, number>;
  shifts: ShiftLike[];
  staff: StaffPresenceEntry[];
}

function timeOfDayString(date: Date): string {
  // IST time-of-day HH:mm, matching the IST-based date convention used for `date`.
  return date.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
}

// shift.startTime marks the official start — check-ins up to shift.lateAfter
// still count as on-time so a minor clock/network lag isn't punished.
// shift.lateAfter and shift.halfDayAfter are the actual status cutoffs. Each
// employee follows their own shift (teachers, sports, guards, helpers…).
export function statusForCheckIn(time: Date, shift: Pick<ShiftLike, 'startTime' | 'lateAfter' | 'halfDayAfter'>): StaffAttendanceStatus {
  const t = timeOfDayString(time);
  if (t <= shift.startTime || t <= shift.lateAfter) return 'present';
  if (t <= shift.halfDayAfter) return 'late';
  return 'half_day';
}

async function shiftFor(employee: { role: string; designation?: string; shiftKey?: string }, schoolId: string): Promise<ShiftLike> {
  const { staffShifts, attendanceRules } = await schoolSettingsService.getSettings(schoolId);
  return resolveShift(employee, staffShifts, attendanceRules);
}

function toSummary(employee: IEmployee): EmployeeSummary {
  return {
    photoUrl: employee.photoUrl,
    fullName: employee.fullName,
    department: employee.department,
    designation: employee.designation,
  };
}

type FenceSettings = { latitude?: number; longitude?: number; radiusMeters: number };

/**
 * The one on-campus test behind every location check-in (automatic and the
 * Check In button). Throws on a fix too imprecise to trust; otherwise says
 * whether it counts as inside the school geofence.
 */
function checkOnCampus(pos: { latitude: number; longitude: number; accuracy: number }, fence: FenceSettings) {
  if (pos.accuracy > MAX_GEO_ACCURACY_METERS) {
    throw new ValidationError(`Location is too imprecise (±${Math.round(pos.accuracy)} m). Move to an open area and try again.`);
  }
  const distance = Math.round(distanceMeters(pos.latitude, pos.longitude, fence.latitude!, fence.longitude!));
  const location: IStaffAttendancePunchLocation = {
    latitude: pos.latitude, longitude: pos.longitude, accuracyMeters: Math.round(pos.accuracy), distanceMeters: distance,
  };
  return { inside: isInsideFence(distance, pos.accuracy, fence.radiusMeters), distanceMeters: distance, radiusMeters: fence.radiusMeters, location };
}

export interface StaffRegister {
  month: string;
  today: string;
  /** The school's first staff check-in; earlier days are not tracked. */
  trackingSince: string | null;
  days: Array<{ date: string; schoolDay: boolean }>;
  staff: Array<{
    employeeId: string; fullName: string; role: string; designation: string; group: PresenceGroup;
    marks: Record<string, RegisterMark>; totals: RegisterTotals; avgCheckIn: string | null; workedHours: number;
  }>;
  summary: { employees: number; schoolDaysSoFar: number; neverCheckedIn: number; absentDays: number; lateDays: number };
}

export const staffAttendanceService = {
  async scanQr(rawInput: unknown, ctx: AuthContext): Promise<ScanResult> {
    const { token, device } = scanQrSchema.parse(rawInput);

    const employee = await employeeService.verifyQrToken(token, ctx.schoolId);
    return this.punch(employee, ctx, device ?? 'web');
  },

  /** Teacher self-service: resolve the caller's own employee record. */
  async ownEmployee(ctx: AuthContext): Promise<IEmployee> {
    const employee = await employeeService.resolveOwnEmployee(ctx);
    if (!employee) {
      throw new NotFoundError('Your staff record (ask the office to add you under Employees, with your login email)');
    }
    return employee;
  },

  /**
   * Teacher marks their own attendance: first tap checks in, second checks out.
   * While the school geofence is on, a tap only counts from inside it — the
   * device location must come with it — otherwise the button would let anyone
   * check in from home and the geofence would mean nothing.
   */
  async selfPunch(ctx: AuthContext, rawInput: unknown = {}): Promise<ScanResult> {
    const input = selfPunchSchema.parse(rawInput ?? {});
    const { geofence } = await schoolSettingsService.getSettings(ctx.schoolId);
    const fenceOn = !!geofence?.enabled && geofence.latitude !== undefined && geofence.longitude !== undefined;
    const employee = await this.ownEmployee(ctx);
    if (!fenceOn) return this.punch(employee, ctx, 'self');

    if (input.latitude === undefined || input.longitude === undefined || input.accuracy === undefined) {
      throw new ValidationError('Your school checks attendance by location. Allow location access for SchoolOS, then tap again.');
    }
    const check = checkOnCampus({ latitude: input.latitude, longitude: input.longitude, accuracy: input.accuracy }, geofence);
    if (!check.inside) {
      throw new ValidationError(`You are about ${check.distanceMeters} m from school. Check in once you are on campus (within ${check.radiusMeters} m).`);
    }
    return this.punch(employee, ctx, 'self', check.location);
  },

  async selfToday(ctx: AuthContext): Promise<IStaffAttendanceRecord | null> {
    // Read-only: links an existing record but never creates one (only a tap does).
    const employee = await employeeService.getEmployeeByUserId(ctx.userId, ctx.schoolId);
    if (!employee) return null;
    return staffAttendanceRepository.findForEmployeeOnDate(
      ctx.schoolId, employee.employeeId, staffAttendanceRepository.todayString(),
    );
  },

  /**
   * Automatic check-in from the staff member's own device location. The
   * client only calls this once it believes it is inside the geofence, but
   * the distance is re-checked here against the school's saved location so a
   * stale or edited client can't check someone in from home. Only ever
   * checks IN — leaving the campus never auto-checks out.
   */
  async geoCheckIn(rawInput: unknown, ctx: AuthContext): Promise<GeoCheckInResult> {
    const { latitude, longitude, accuracy } = geoCheckInSchema.parse(rawInput);
    const { geofence, staffShifts, attendanceRules } = await schoolSettingsService.getSettings(ctx.schoolId);

    if (!geofence?.enabled || geofence.latitude === undefined || geofence.longitude === undefined) {
      throw new ValidationError('Automatic check-in is not set up for this school');
    }
    // Fails fast on an imprecise fix, before any lookup.
    const check = checkOnCampus({ latitude, longitude, accuracy }, geofence);

    const employee = await this.ownEmployee(ctx);
    const shift = resolveShift(employee, staffShifts, attendanceRules);
    if (timeOfDayString(new Date()) >= shift.endTime) {
      throw new ValidationError(`Your working hours (${shift.name}) are over for today`);
    }

    const base = { distanceMeters: check.distanceMeters, radiusMeters: check.radiusMeters };
    if (!check.inside) return { inside: false, ...base };

    const existing = await staffAttendanceRepository.findForEmployeeOnDate(
      ctx.schoolId, employee.employeeId, staffAttendanceRepository.todayString(),
    );
    if (existing?.checkIn || existing?.status === 'absent') {
      // Already in (or the principal marked them absent) — never overwrite.
      return { inside: true, ...base, action: 'already_marked', record: existing };
    }

    const result = await this.punch(employee, ctx, 'geofence', check.location);
    return { inside: true, ...base, action: result.action, record: result.record };
  },

  /** Live board for the principal: every active employee as a green / yellow / red dot. */
  async presenceBoard(ctx: AuthContext): Promise<StaffPresenceBoard> {
    const date = staffAttendanceRepository.todayString();
    const { Employee } = await import('../employees/employee.model');
    const { User } = await import('../users/user.model');
    const { Teacher } = await import('../teachers/teacher.model');
    const { LeaveRequest } = await import('../leave-requests/leave-request.model');
    const [settings, employees, records, users, teachers, leaves] = await Promise.all([
      schoolSettingsService.getSettings(ctx.schoolId),
      Employee.find({ schoolId: ctx.schoolId, isDeleted: false, status: 'active' })
        .select('employeeId fullName role designation photoUrl shiftKey userId teacherId email')
        .sort({ fullName: 1 })
        .lean<{ employeeId: string; fullName: string; role: string; designation: string; photoUrl?: string; shiftKey?: string; userId?: string; teacherId?: string; email?: string }[]>(),
      staffAttendanceRepository.listByDate(ctx.schoolId, date),
      // Avatars live on the login account; staff are linked by userId, else by email.
      User.find({ schoolId: ctx.schoolId, deletedAt: { $exists: false }, avatarPreset: { $exists: true } })
        .select('email avatarPreset')
        .lean<{ _id: unknown; email?: string; avatarPreset?: string }[]>(),
      Teacher.find({ schoolId: ctx.schoolId, isDeleted: false })
        .select('employeeId email')
        .lean<{ _id: unknown; employeeId?: string; email?: string }[]>(),
      // Approved full-day leave covering today → grey "on leave" instead of red.
      LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', leaveType: 'full_day', dateFrom: { $lte: date }, dateTo: { $gte: date } })
        .select('teacherId')
        .lean<{ teacherId: string }[]>(),
    ]);

    const avatarByUserId = new Map(users.map((u) => [String(u._id), u.avatarPreset]));
    const avatarByEmail = new Map(users.filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u.avatarPreset]));
    const teacherById = new Map(teachers.map((t) => [String(t._id), t]));
    const teacherEmailByEmployeeId = new Map(teachers.filter((t) => t.employeeId && t.email).map((t) => [t.employeeId!, t.email!.toLowerCase()]));
    const onLeaveEmployeeIds = new Set(
      leaves.map((l) => teacherById.get(l.teacherId)?.employeeId).filter((id): id is string => Boolean(id)),
    );
    const avatarFor = (emp: { employeeId: string; userId?: string; teacherId?: string; email?: string }) => {
      if (emp.userId && avatarByUserId.has(emp.userId)) return avatarByUserId.get(emp.userId);
      const emails = [
        emp.email?.toLowerCase(),
        emp.teacherId ? teacherById.get(emp.teacherId)?.email?.toLowerCase() : undefined,
        teacherEmailByEmployeeId.get(emp.employeeId),
      ];
      for (const e of emails) if (e && avatarByEmail.has(e)) return avatarByEmail.get(e);
      return undefined;
    };

    const { startTime, schoolEndTime } = settings.attendanceRules;
    const shifts = settings.staffShifts ?? [];
    const now = timeOfDayString(new Date());
    const byEmp = new Map(records.map((r) => [r.employeeId, r]));
    const counts: Record<PresenceState, number> = { arrived: 0, expected: 0, absent: 0, on_leave: 0 };

    const staff = employees.map((emp): StaffPresenceEntry => {
      const record = byEmp.get(emp.employeeId);
      const shift = resolveShift(emp, shifts, settings.attendanceRules);
      // Yellow until *their* shift starts — a sports coach due at 13:30 isn't red at 9 am.
      const state = presenceState(record, now, shift.startTime, onLeaveEmployeeIds.has(emp.employeeId));
      counts[state]++;
      return {
        employeeId: emp.employeeId,
        fullName: emp.fullName,
        designation: emp.designation,
        role: emp.role,
        group: presenceGroup(emp.role, emp.designation),
        photoUrl: emp.photoUrl,
        avatarPreset: avatarFor(emp),
        state,
        shiftKey: shift.key,
        shiftName: shift.name,
        shiftStart: shift.startTime,
        shiftEnd: shift.endTime,
        shiftAssigned: Boolean(emp.shiftKey && shifts.some((s) => s.key === emp.shiftKey)),
        status: record?.status,
        checkInTime: record?.checkIn?.time,
        via: record?.checkIn?.device,
      };
    });

    return {
      date, now, startTime, schoolEndTime,
      geofenceEnabled: Boolean(settings.geofence?.enabled),
      counts,
      shifts: shifts.map((s) => ({ key: s.key, name: s.name, startTime: s.startTime, lateAfter: s.lateAfter, halfDayAfter: s.halfDayAfter, endTime: s.endTime })),
      staff,
    };
  },

  /**
   * The month's attendance register for every active employee: one mark per
   * day and the month's totals, with Sundays and school holidays off and
   * approved full-day leave shown as leave, never as absent.
   */
  async monthlyRegister(rawQuery: unknown, ctx: AuthContext): Promise<StaffRegister> {
    const today = staffAttendanceRepository.todayString();
    const month = registerQuerySchema.parse(rawQuery).month ?? today.slice(0, 7);
    const [y, m] = month.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dates = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
    const first = dates[0];
    const last = dates[dates.length - 1];

    const { Employee } = await import('../employees/employee.model');
    const { Teacher } = await import('../teachers/teacher.model');
    const { LeaveRequest } = await import('../leave-requests/leave-request.model');
    const { SchoolEvent } = await import('../events/event.model');
    const { StaffAttendanceRecord: StaffAttendance } = await import('./staff-attendance.model');
    const [employees, records, teachers, leaves, holidays, firstRecord] = await Promise.all([
      Employee.find({ schoolId: ctx.schoolId, isDeleted: false, status: 'active' })
        .select('employeeId fullName role designation teacherId joiningDate')
        .sort({ fullName: 1 })
        .lean<{ employeeId: string; fullName: string; role: string; designation: string; teacherId?: string; joiningDate?: Date }[]>(),
      StaffAttendance.find({ schoolId: ctx.schoolId, date: { $gte: first, $lte: last } })
        .select('employeeId date status checkIn.time workingMinutes')
        .lean<Array<{ employeeId: string; date: string; status: StaffAttendanceStatus; checkIn?: { time: Date }; workingMinutes?: number }>>(),
      Teacher.find({ schoolId: ctx.schoolId }).select('employeeId').lean<{ _id: unknown; employeeId?: string }[]>(),
      LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', leaveType: 'full_day', dateFrom: { $lte: last }, dateTo: { $gte: first } })
        .select('teacherId dateFrom dateTo')
        .lean<{ teacherId: string; dateFrom: string; dateTo: string }[]>(),
      SchoolEvent.find({
        schoolId: ctx.schoolId, isDeleted: false, eventType: 'holiday',
        startDate: { $lte: new Date(`${last}T23:59:59.999Z`) }, endDate: { $gte: new Date(`${first}T00:00:00.000Z`) },
      }).select('startDate endDate').lean<{ startDate: Date; endDate: Date }[]>(),
      // The school's first staff check-in ever: days before it were never tracked.
      StaffAttendance.findOne({ schoolId: ctx.schoolId }).sort({ date: 1 }).select('date').lean<{ date: string }>(),
    ]);
    const schoolTrackFrom = firstRecord?.date;
    // Someone whose HR record is inactive but who did check in this month is
    // still shown, so no real punch is left out of the register.
    const listed = new Set(employees.map((e) => e.employeeId));
    const unlisted = [...new Set(records.map((r) => r.employeeId))].filter((id) => !listed.has(id));
    if (unlisted.length) {
      employees.push(...await Employee.find({ schoolId: ctx.schoolId, isDeleted: false, employeeId: { $in: unlisted } })
        .select('employeeId fullName role designation teacherId joiningDate')
        .lean<{ employeeId: string; fullName: string; role: string; designation: string; teacherId?: string; joiningDate?: Date }[]>());
      employees.sort((a, b) => a.fullName.localeCompare(b.fullName));
    }

    // Same calendar-day convention as attendance-reminder.job#isNonSchoolDay.
    const isHoliday = (d: string) => holidays.some((h) => h.startDate <= new Date(`${d}T23:59:59.999Z`) && h.endDate >= new Date(`${d}T00:00:00.000Z`));
    const days = dates.map((date) => ({
      date,
      schoolDay: new Date(`${date}T00:00:00Z`).getUTCDay() !== 0 && !isHoliday(date),
    }));

    // Leave is filed against a Teacher; map it to that teacher's employee record.
    const empIdByTeacher = new Map(teachers.filter((t) => t.employeeId).map((t) => [String(t._id), t.employeeId!]));
    for (const e of employees) if (e.teacherId) empIdByTeacher.set(e.teacherId, e.employeeId);
    const leaveByEmp = new Map<string, Set<string>>();
    for (const l of leaves) {
      const emp = empIdByTeacher.get(l.teacherId);
      if (!emp) continue;
      const set = leaveByEmp.get(emp) ?? new Set<string>();
      for (const d of dates) if (d >= l.dateFrom && d <= l.dateTo) set.add(d);
      leaveByEmp.set(emp, set);
    }
    const recsByEmp = new Map<string, typeof records>();
    for (const r of records) recsByEmp.set(r.employeeId, [...(recsByEmp.get(r.employeeId) ?? []), r]);

    const staff = employees.map((e) => {
      const recs = recsByEmp.get(e.employeeId) ?? [];
      const joined = e.joiningDate ? new Date(e.joiningDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : undefined;
      const trackFrom = schoolTrackFrom && joined && joined > schoolTrackFrom ? joined : schoolTrackFrom;
      const { marks, totals } = registerRow(days, today, new Map(recs.map((r) => [r.date, r])), leaveByEmp.get(e.employeeId) ?? new Set(), trackFrom);
      const ins = recs.filter((r) => r.checkIn?.time).map((r) => timeOfDayString(new Date(r.checkIn!.time)));
      const avgCheckIn = ins.length
        ? (() => { const mins = Math.round(ins.reduce((a, t) => a + Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)), 0) / ins.length); return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`; })()
        : null;
      return {
        employeeId: e.employeeId, fullName: e.fullName, role: e.role, designation: e.designation,
        group: presenceGroup(e.role, e.designation),
        marks, totals, avgCheckIn,
        workedHours: Math.round(recs.reduce((a, r) => a + (r.workingMinutes ?? 0), 0) / 6) / 10,
      };
    });

    const schoolDaysSoFar = days.filter((d) => d.schoolDay && d.date <= today && Boolean(schoolTrackFrom) && d.date >= schoolTrackFrom!).length;
    return {
      month, today, days, staff, trackingSince: schoolTrackFrom ?? null,
      summary: {
        employees: staff.length,
        schoolDaysSoFar,
        neverCheckedIn: staff.filter((s) => s.totals.present + s.totals.late + s.totals.halfDay === 0).length,
        absentDays: staff.reduce((a, s) => a + s.totals.absent, 0),
        lateDays: staff.reduce((a, s) => a + s.totals.late, 0),
      },
    };
  },

  /** Principal/admin sets which working-hours shift an employee follows (null = role default). */
  async assignShift(employeeId: string, rawInput: unknown, ctx: AuthContext) {
    const { shiftKey } = assignShiftSchema.parse(rawInput);
    const employee = await employeeRepository.findByEmployeeId(employeeId, ctx.schoolId);
    if (!employee) throw new NotFoundError('Employee');

    if (shiftKey) {
      const { staffShifts } = await schoolSettingsService.getSettings(ctx.schoolId);
      if (!staffShifts?.some((s) => s.key === shiftKey)) throw new ValidationError('Unknown shift');
    }
    employee.shiftKey = shiftKey ?? undefined;
    await employee.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'staff_attendance.shift_assigned', resource: 'staff_attendance',
      resourceId: employee.employeeId, details: { employeeId, shiftKey: shiftKey ?? 'default' },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });
    return { employeeId, shiftKey: employee.shiftKey ?? null };
  },

  async punch(
    employee: IEmployee,
    ctx: AuthContext,
    device: string,
    location?: IStaffAttendancePunchLocation,
  ): Promise<ScanResult> {
    const date = staffAttendanceRepository.todayString();
    let record = await staffAttendanceRepository.findForEmployeeOnDate(ctx.schoolId, employee.employeeId, date);

    if (!record) {
      record = await staffAttendanceRepository.create({
        employeeId: employee.employeeId,
        employeeObjectId: employee._id.toString(),
        schoolId: ctx.schoolId,
        date,
      });
    }

    const now = new Date();

    if (!record.checkIn) {
      const shift = await shiftFor(employee, ctx.schoolId);
      record.checkIn = { time: now, recordedBy: ctx.userId, device, ...(location ? { location } : {}) };
      record.status = statusForCheckIn(now, shift);
      await record.save();

      auditService.log({
        userId: ctx.userId, userDisplayName: ctx.displayName,
        action: 'staff_attendance.checked_in', resource: 'staff_attendance',
        resourceId: record._id.toString(),
        details: { employeeId: employee.employeeId, status: record.status, via: device },
        ip: ctx.ip, schoolId: ctx.schoolId,
      });

      return { action: 'check_in', record, employee: toSummary(employee) };
    }

    if (!record.checkOut) {
      record.checkOut = { time: now, recordedBy: ctx.userId, device, ...(location ? { location } : {}) };
      record.workingMinutes = Math.round((now.getTime() - new Date(record.checkIn.time).getTime()) / 60000);
      await record.save();

      auditService.log({
        userId: ctx.userId, userDisplayName: ctx.displayName,
        action: 'staff_attendance.checked_out', resource: 'staff_attendance',
        resourceId: record._id.toString(),
        details: { employeeId: employee.employeeId, workingMinutes: record.workingMinutes },
        ip: ctx.ip, schoolId: ctx.schoolId,
      });

      return { action: 'check_out', record, employee: toSummary(employee) };
    }

    // Both check-in and check-out already exist — idempotent response, not an
    // error, so a duplicate/accidental re-scan renders gracefully in the UI.
    return { action: 'already_marked', record, employee: toSummary(employee) };
  },

  /** Manual present/absent/late/half-day mark — the fallback for when a
   *  staff member's QR isn't handy. Same one-record-per-employee-per-day
   *  model as scanQr, just skipping the check-in/check-out punch clock. */
  async markManual(rawInput: unknown, ctx: AuthContext): Promise<ScanResult> {
    const { employeeId, status, checkInTime, checkOutTime, reason } = manualMarkSchema.parse(rawInput);

    const employee = await employeeRepository.findByEmployeeId(employeeId, ctx.schoolId);
    if (!employee) throw new NotFoundError('Employee');

    const date = staffAttendanceRepository.todayString();
    const now = new Date();
    const at = (hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
    for (const t of [checkInTime, checkOutTime]) {
      if (t && at(t).getTime() > now.getTime() + 60_000) throw new ValidationError(`${t} is later than now`);
    }

    let record = await staffAttendanceRepository.findForEmployeeOnDate(ctx.schoolId, employee.employeeId, date);
    if (!record) {
      record = await staffAttendanceRepository.create({
        employeeId: employee.employeeId,
        employeeObjectId: employee._id.toString(),
        schoolId: ctx.schoolId,
        date,
      });
    }

    const punch = (time: Date) => ({ time, recordedBy: ctx.userId, device: 'manual', ...(reason ? { note: reason } : {}) });
    record.status = status;
    if (status === 'absent') {
      // An absent mark replaces any earlier punch, so the register never shows "absent, arrived 8:05".
      record.checkIn = undefined;
      record.checkOut = undefined;
      record.workingMinutes = undefined;
    } else {
      if (checkInTime) record.checkIn = punch(at(checkInTime));
      else if (!record.checkIn) record.checkIn = punch(now);
      if (checkOutTime) {
        const out = at(checkOutTime);
        if (out <= record.checkIn!.time) throw new ValidationError('Leaving time must be after arrival time');
        record.checkOut = punch(out);
        record.workingMinutes = Math.round((out.getTime() - record.checkIn!.time.getTime()) / 60_000);
      }
    }
    await record.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'staff_attendance.marked_manual', resource: 'staff_attendance',
      resourceId: record._id.toString(),
      details: { employeeId: employee.employeeId, status, checkInTime, checkOutTime, reason },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return { action: checkOutTime ? 'check_out' : 'check_in', record, employee: toSummary(employee) };
  },

  async listToday(ctx: AuthContext): Promise<IStaffAttendanceRecord[]> {
    const date = staffAttendanceRepository.todayString();
    return staffAttendanceRepository.listByDate(ctx.schoolId, date);
  },

  async listForEmployee(employeeId: string, rawQuery: unknown, ctx: AuthContext): Promise<IStaffAttendanceRecord[]> {
    const { from, to } = employeeHistoryQuerySchema.parse(rawQuery);
    if (!employeeId) throw new ValidationError('employeeId is required');
    return staffAttendanceRepository.listForEmployee(ctx.schoolId, employeeId, { from, to });
  },

  /** Summary of today's attendance across Teaching + Non-Teaching staff (cleaners, peons, drivers, etc.). */
  async summaryToday(ctx: AuthContext) {
    const date = staffAttendanceRepository.todayString();
    const { Employee } = await import('../employees/employee.model');
    const [employees, records] = await Promise.all([
      Employee.find({ schoolId: ctx.schoolId, isDeleted: false, status: 'active' })
        .select('_id employeeId fullName role designation department')
        .lean<{ _id: unknown; employeeId: string; fullName: string; role: string; designation?: string; department?: string }[]>(),
      staffAttendanceRepository.listByDate(ctx.schoolId, date),
    ]);

    const byEmp = new Map(records.map((r) => [r.employeeId, r.status]));
    const TEACHING_ROLES = new Set(['teacher', 'principal', 'vice_principal']);

    const groups = new Map<string, { label: string; category: 'teaching' | 'non_teaching'; total: number; present: number; absent: number; late: number; unmarked: number }>();

    for (const emp of employees) {
      const isTeaching = TEACHING_ROLES.has(emp.role);
      const label = isTeaching
        ? 'Teachers & Academic'
        : emp.designation?.trim() || (emp.role === 'peon' ? 'Cleaners & Support' : emp.role.replace(/_/g, ' '));
      const key = `${isTeaching ? 'teaching' : 'non_teaching'}:${label.toLowerCase()}`;
      if (!groups.has(key)) {
        groups.set(key, {
          label,
          category: isTeaching ? 'teaching' : 'non_teaching',
          total: 0,
          present: 0,
          absent: 0,
          late: 0,
          unmarked: 0,
        });
      }
      const g = groups.get(key)!;
      g.total++;
      const st = byEmp.get(emp.employeeId);
      if (st === 'present') g.present++;
      else if (st === 'late') g.late++;
      else if (st === 'absent') g.absent++;
      else g.unmarked++;
    }

    const breakdown = [...groups.values()];
    const teaching = breakdown.filter((b) => b.category === 'teaching');
    const nonTeaching = breakdown.filter((b) => b.category === 'non_teaching');
    const sum = (arr: typeof breakdown) => ({
      total: arr.reduce((s, x) => s + x.total, 0),
      present: arr.reduce((s, x) => s + x.present + x.late, 0),
      absent: arr.reduce((s, x) => s + x.absent, 0),
      unmarked: arr.reduce((s, x) => s + x.unmarked, 0),
    });

    return {
      date,
      teaching: sum(teaching),
      nonTeaching: sum(nonTeaching),
      breakdown,
    };
  },
};
