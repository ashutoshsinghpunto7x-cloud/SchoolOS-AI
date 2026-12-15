import { staffAttendanceRepository } from './staff-attendance.repository';
import { scanQrSchema, employeeHistoryQuerySchema, manualMarkSchema, geoCheckInSchema, assignShiftSchema } from './staff-attendance.validation';
import { distanceMeters, presenceGroup, presenceState, resolveShift, MAX_GEO_ACCURACY_METERS, PresenceGroup, PresenceState, ShiftLike } from './staff-presence';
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

export const staffAttendanceService = {
  async scanQr(rawInput: unknown, ctx: AuthContext): Promise<ScanResult> {
    const { token, device } = scanQrSchema.parse(rawInput);

    const employee = await employeeService.verifyQrToken(token, ctx.schoolId);
    return this.punch(employee, ctx, device ?? 'web');
  },

  /** Teacher self-service: resolve the caller's own employee record. */
  async ownEmployee(ctx: AuthContext): Promise<IEmployee> {
    const employee = await employeeService.getEmployeeByUserId(ctx.userId, ctx.schoolId);
    if (!employee) throw new NotFoundError('Your employee record');
    return employee;
  },

  /** Teacher marks their own attendance: first tap checks in, second checks out. */
  async selfPunch(ctx: AuthContext): Promise<ScanResult> {
    const employee = await this.ownEmployee(ctx);
    return this.punch(employee, ctx, 'self');
  },

  async selfToday(ctx: AuthContext): Promise<IStaffAttendanceRecord | null> {
    const employee = await this.ownEmployee(ctx);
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
    if (accuracy > MAX_GEO_ACCURACY_METERS) {
      throw new ValidationError(`Location is too imprecise (±${Math.round(accuracy)} m). Move to an open area and try again.`);
    }

    const employee = await this.ownEmployee(ctx);
    const shift = resolveShift(employee, staffShifts, attendanceRules);
    if (timeOfDayString(new Date()) >= shift.endTime) {
      throw new ValidationError(`Your working hours (${shift.name}) are over for today`);
    }

    const distance = Math.round(distanceMeters(latitude, longitude, geofence.latitude, geofence.longitude));
    const base = { distanceMeters: distance, radiusMeters: geofence.radiusMeters };
    if (distance > geofence.radiusMeters) return { inside: false, ...base };

    const existing = await staffAttendanceRepository.findForEmployeeOnDate(
      ctx.schoolId, employee.employeeId, staffAttendanceRepository.todayString(),
    );
    if (existing?.checkIn || existing?.status === 'absent') {
      // Already in (or the principal marked them absent) — never overwrite.
      return { inside: true, ...base, action: 'already_marked', record: existing };
    }

    const location: IStaffAttendancePunchLocation = {
      latitude, longitude, accuracyMeters: Math.round(accuracy), distanceMeters: distance,
    };
    const result = await this.punch(employee, ctx, 'geofence', location);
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
      // Profile photos set from "Edit profile" live on the login account;
      // staff are linked by userId, else by email.
      User.find({ schoolId: ctx.schoolId, deletedAt: { $exists: false }, avatarUrl: { $exists: true, $ne: '' } })
        .select('email avatarUrl')
        .lean<{ _id: unknown; email?: string; avatarUrl?: string }[]>(),
      Teacher.find({ schoolId: ctx.schoolId, isDeleted: false })
        .select('employeeId email photoUrl')
        .lean<{ _id: unknown; employeeId?: string; email?: string; photoUrl?: string }[]>(),
      // Approved full-day leave covering today → grey "on leave" instead of red.
      LeaveRequest.find({ schoolId: ctx.schoolId, status: 'approved', leaveType: 'full_day', dateFrom: { $lte: date }, dateTo: { $gte: date } })
        .select('teacherId')
        .lean<{ teacherId: string }[]>(),
    ]);

    const photoByUserId = new Map(users.map((u) => [String(u._id), u.avatarUrl]));
    const photoByEmail = new Map(users.filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u.avatarUrl]));
    const teacherById = new Map(teachers.map((t) => [String(t._id), t]));
    const teacherEmailByEmployeeId = new Map(teachers.filter((t) => t.employeeId && t.email).map((t) => [t.employeeId!, t.email!.toLowerCase()]));
    const onLeaveEmployeeIds = new Set(
      leaves.map((l) => teacherById.get(l.teacherId)?.employeeId).filter((id): id is string => Boolean(id)),
    );
    const teacherPhotoByEmployeeId = new Map(teachers.filter((t) => t.employeeId && t.photoUrl).map((t) => [t.employeeId!, t.photoUrl!]));
    /** Employee photo, else the photo on their login account, else their teacher record's photo. */
    const photoFor = (emp: { employeeId: string; photoUrl?: string; userId?: string; teacherId?: string; email?: string }) => {
      if (emp.photoUrl) return emp.photoUrl;
      if (emp.userId && photoByUserId.has(emp.userId)) return photoByUserId.get(emp.userId);
      const teacher = emp.teacherId ? teacherById.get(emp.teacherId) : undefined;
      const emails = [emp.email?.toLowerCase(), teacher?.email?.toLowerCase(), teacherEmailByEmployeeId.get(emp.employeeId)];
      for (const e of emails) if (e && photoByEmail.has(e)) return photoByEmail.get(e);
      return teacher?.photoUrl ?? teacherPhotoByEmployeeId.get(emp.employeeId);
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
        photoUrl: photoFor(emp),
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
      record.checkOut = { time: now, recordedBy: ctx.userId, device };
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
    const { employeeId, status } = manualMarkSchema.parse(rawInput);

    const employee = await employeeRepository.findByEmployeeId(employeeId, ctx.schoolId);
    if (!employee) throw new NotFoundError('Employee');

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
    record.status = status;
    if (status !== 'absent' && !record.checkIn) {
      record.checkIn = { time: now, recordedBy: ctx.userId, device: 'manual' };
    }
    await record.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'staff_attendance.marked_manual', resource: 'staff_attendance',
      resourceId: record._id.toString(),
      details: { employeeId: employee.employeeId, status },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return { action: 'check_in', record, employee: toSummary(employee) };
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
