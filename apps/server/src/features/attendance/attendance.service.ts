import { attendanceRepository, PaginatedAttendance, AttendanceSummary } from './attendance.repository';
import { IAttendance } from './attendance.model';
import {
  singleAttendanceSchema,
  bulkAttendanceSchema,
  updateAttendanceSchema,
  listAttendanceSchema,
  studentHistorySchema,
  classAttendanceSchema,
  summarySchema,
  overviewSchema,
} from './attendance.validation';
import { NotFoundError, ValidationError, ForbiddenError } from '../../middlewares/errorHandler';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import { studentRepository } from '../students/student.repository';
import { Teacher } from '../teachers/teacher.model';
import { Employee } from '../employees/employee.model';
import { markReason, teacherForUser } from './attendance-access';
import { classTeacherRepository } from '../classes/class-teacher.repository';
import { schoolClassRepository } from '../school-classes/school-class.repository';
import { StaffAttendanceRecord, StaffAttendanceStatus } from '../staff-attendance/staff-attendance.model';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { attendanceNotificationService } from '../communication/attendance-notification.service';
import { isNonSchoolDay } from './attendance-reminder.job';
import type { ClassAttendanceOverview, TeacherAttendanceOverview } from '@schoolos/types';

// Teachers may only mark/edit attendance for the current day — past dates are
// permanently view-only (no backfilling forgotten days) and future dates are
// not yet in session. Same-day editing additionally closes at the principal's
// configured cutoff time, if one is set. Admins/principals are exempt, same
// as the class-assignment check below.
async function assertAttendanceEditableForTeacher(ctx: AuthContext, date: string): Promise<void> {
  if (ctx.role !== 'teacher') return;

  const today = attendanceRepository.todayString();
  if (date !== today) {
    throw new ValidationError('Attendance can only be marked or edited for today — past attendance is view-only and future dates are not allowed.');
  }

  const settings = await schoolSettingsService.getSettings(ctx.schoolId);
  const cutoffTime = settings.attendanceEditPolicy?.cutoffTime;
  if (cutoffTime) {
    const nowTime = new Date().toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
    });
    if (nowTime > cutoffTime) {
      throw new ValidationError(`Attendance editing is closed for today after ${cutoffTime}. Contact your principal for changes.`);
    }
  }
}

// Only the class teacher assigned to a class/section (by admin/principal) may
// mark its attendance — teaching a subject there is not enough, since a
// subject teacher marking attendance for someone else's class would produce
// attendance no one is accountable for. An active substitute for that class
// on the given date is allowed too, since that's the whole point of a
// substitution. No-op for non-teacher roles (admin/principal already have
// school-wide authority here).
async function assertTeacherCanMarkClass(
  ctx: AuthContext,
  cls: string,
  section: string,
  date: string,
): Promise<void> {
  if (ctx.role !== 'teacher') return;
  const teacher = await teacherForUser(ctx);
  if (!teacher) throw new ForbiddenError('Teacher profile not found for this login. Ask the office to set your login email on your teacher record.');
  const reason = await markReason(ctx.schoolId, String(teacher._id), cls, section, date);
  if (!reason) {
    throw new ForbiddenError(
      `You can't mark Class ${cls}-${section}: only its class teacher, the teacher covering its first period today, or a teacher the principal appointed can.`,
    );
  }
}

// ── Service ───────────────────────────────────────────────────────────────────

export const attendanceService = {
  async markSingle(rawInput: unknown, ctx: AuthContext): Promise<IAttendance> {
    const data = singleAttendanceSchema.parse(rawInput);

    await assertAttendanceEditableForTeacher(ctx, data.date);
    await assertTeacherCanMarkClass(ctx, data.class, data.section, data.date);

    const student = await studentRepository.findById(data.studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');

    const record = await attendanceRepository.upsert({
      studentId:    data.studentId,
      class:        data.class,
      section:      data.section,
      date:         data.date,
      status:       data.status,
      note:         data.note,
      schoolId:     ctx.schoolId,
      markedById:   ctx.userId,
      markedByName: ctx.displayName,
      markedAt:     new Date(),
    });

    auditService.log({
      userId:          ctx.userId,
      userDisplayName: ctx.displayName,
      action:          'attendance.marked',
      resource:        'attendance',
      resourceId:      record._id.toString(),
      details:         { studentId: data.studentId, date: data.date, status: data.status },
      ip:              ctx.ip,
      schoolId:        ctx.schoolId,
    });

    void attendanceNotificationService.syncAfterChange(data.date, data.class, data.section, ctx);

    return record;
  },

  /**
   * Narrow write path for the Front Desk: record an emergency half-day
   * departure for a student. Reception has no general attendance-write
   * access, so this can only ever set status 'half_day', and only for today.
   */
  async markHalfDay(rawInput: unknown, ctx: AuthContext): Promise<IAttendance> {
    const input = (rawInput && typeof rawInput === 'object' ? rawInput : {}) as Record<string, unknown>;
    const data = singleAttendanceSchema.parse({ ...input, status: 'half_day' });
    if (ctx.role === 'reception' && data.date !== attendanceRepository.todayString()) {
      throw new ValidationError('Half-day leave can only be recorded for today.');
    }
    return this.markSingle(data, ctx);
  },

  async bulkMark(rawInput: unknown, ctx: AuthContext): Promise<IAttendance[]> {
    const data = bulkAttendanceSchema.parse(rawInput);

    await assertAttendanceEditableForTeacher(ctx, data.date);
    await assertTeacherCanMarkClass(ctx, data.class, data.section, data.date);

    const records = await attendanceRepository.bulkUpsert(
      data.records.map((r) => ({
        studentId:    r.studentId,
        schoolId:     ctx.schoolId,
        class:        data.class,
        section:      data.section,
        date:         data.date,
        status:       r.status,
        note:         r.note,
        markedById:   ctx.userId,
        markedByName: ctx.displayName,
        markedAt:     new Date(),
      }))
    );

    auditService.log({
      userId:          ctx.userId,
      userDisplayName: ctx.displayName,
      action:          'attendance.bulk_marked',
      resource:        'attendance',
      resourceId:      `${data.class}-${data.section}-${data.date}`,
      details:         { class: data.class, section: data.section, date: data.date, count: records.length },
      ip:              ctx.ip,
      schoolId:        ctx.schoolId,
    });

    // Parents are brought up to date per student (newly absent children, and
    // an apology for any child told absent who is now present) when the school
    // sends automatically or parents of this date were already messaged.
    // Fire-and-forget: a slow or failed message never delays the save itself.
    void attendanceNotificationService.syncAfterChange(data.date, data.class, data.section, ctx);

    return records;
  },

  async getById(id: string, ctx: AuthContext): Promise<IAttendance> {
    const record = await attendanceRepository.findById(id, ctx.schoolId);
    if (!record) throw new NotFoundError('Attendance record');
    await assertTeacherCanMarkClass(ctx, record.class, record.section, record.date);
    return record;
  },

  async update(id: string, rawInput: unknown, ctx: AuthContext): Promise<IAttendance> {
    const data = updateAttendanceSchema.parse(rawInput);
    if (!data.status && data.note === undefined) throw new ValidationError('No fields to update');

    const existing = await attendanceRepository.findById(id, ctx.schoolId);
    if (!existing) throw new NotFoundError('Attendance record');

    // Same rules as marking: only the assigned class teacher/substitute may
    // edit, and only for today's (still-open) attendance — without this, any
    // teacher could PATCH another class's record by guessing/enumerating ids.
    await assertAttendanceEditableForTeacher(ctx, existing.date);
    await assertTeacherCanMarkClass(ctx, existing.class, existing.section, existing.date);

    const record = await attendanceRepository.update(id, ctx.schoolId, data);
    if (!record) throw new NotFoundError('Attendance record');

    auditService.log({
      userId:          ctx.userId,
      userDisplayName: ctx.displayName,
      action:          'attendance.updated',
      resource:        'attendance',
      resourceId:      id,
      details:         { from: existing.status, to: data.status ?? existing.status },
      ip:              ctx.ip,
      schoolId:        ctx.schoolId,
    });

    if (data.status && data.status !== existing.status) {
      void attendanceNotificationService.syncAfterChange(existing.date, existing.class, existing.section, ctx);
    }

    return record;
  },

  async deleteRecord(id: string, ctx: AuthContext): Promise<void> {
    const existing = await attendanceRepository.findById(id, ctx.schoolId);
    if (!existing) throw new NotFoundError('Attendance record');

    const deleted = await attendanceRepository.softDelete(id, ctx.schoolId, ctx.displayName);
    if (!deleted) throw new NotFoundError('Attendance record');

    auditService.log({
      userId:          ctx.userId,
      userDisplayName: ctx.displayName,
      action:          'attendance.deleted',
      resource:        'attendance',
      resourceId:      id,
      details:         { studentId: existing.studentId, date: existing.date },
      ip:              ctx.ip,
      schoolId:        ctx.schoolId,
    });
  },

  async getClassAttendance(
    cls: string,
    section: string,
    rawQuery: unknown,
    ctx: AuthContext,
  ): Promise<IAttendance[]> {
    const { date } = classAttendanceSchema.parse(rawQuery);
    const targetDate = date ?? attendanceRepository.todayString();
    await assertTeacherCanMarkClass(ctx, cls, section, targetDate);
    return attendanceRepository.findByClassDate(ctx.schoolId, cls, section, targetDate);
  },

  async getStudentHistory(
    studentId: string,
    rawQuery: unknown,
    ctx: AuthContext,
  ): Promise<PaginatedAttendance> {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    // Approximated on the student's current class/section — a teacher may
    // view history for a student in their assigned class, same as they can
    // mark attendance for them today.
    await assertTeacherCanMarkClass(ctx, student.class, student.section, attendanceRepository.todayString());

    const opts = studentHistorySchema.parse(rawQuery);
    return attendanceRepository.findByStudent(ctx.schoolId, studentId, {
      page:     opts.page,
      limit:    opts.limit,
      dateFrom: opts.dateFrom,
      dateTo:   opts.dateTo,
      status:   opts.status,
    });
  },

  async listAll(rawQuery: unknown, ctx: AuthContext): Promise<PaginatedAttendance> {
    const opts = listAttendanceSchema.parse(rawQuery);
    // Unlike getClassAttendance/getStudentHistory, this endpoint has no
    // required class/section in the URL — a teacher could otherwise omit or
    // swap the class/section query params to pull every class's records.
    if (ctx.role === 'teacher') {
      if (!opts.class || !opts.section) {
        throw new ForbiddenError('Specify a class and section to view attendance — use the class-scoped view.');
      }
      await assertTeacherCanMarkClass(ctx, opts.class, opts.section, opts.date ?? attendanceRepository.todayString());
    }
    return attendanceRepository.findAll(ctx.schoolId, opts);
  },

  async getSummary(rawQuery: unknown, ctx: AuthContext): Promise<AttendanceSummary> {
    const opts = summarySchema.parse(rawQuery);
    if (ctx.role === 'teacher') {
      if (!opts.class || !opts.section) {
        throw new ForbiddenError('Specify a class and section to view attendance summary — use the class-scoped view.');
      }
      await assertTeacherCanMarkClass(ctx, opts.class, opts.section, attendanceRepository.todayString());
    }
    return attendanceRepository.getSummary(ctx.schoolId, opts);
  },

  /** Principal/Admin Attendance page — Classes tab. Every class+section defined
   *  in the SchoolClass catalog (the accountant/admin's source of truth), with
   *  its assigned class teacher and present/absent counts for the given date —
   *  so this always reflects whatever classes actually exist in the school,
   *  not a hardcoded list. */
  async getClassOverview(rawQuery: unknown, ctx: AuthContext): Promise<ClassAttendanceOverview> {
    const { date } = overviewSchema.parse(rawQuery);
    const targetDate = date ?? attendanceRepository.todayString();

    const [classes, studentCounts, assignments, breakdown, nonSchoolDay] = await Promise.all([
      schoolClassRepository.findAll(ctx.schoolId),
      studentRepository.getClassSectionCounts(ctx.schoolId),
      classTeacherRepository.findAll(ctx.schoolId),
      attendanceRepository.getClassBreakdown(ctx.schoolId, targetDate),
      isNonSchoolDay(ctx.schoolId, targetDate),
    ]);

    const key = (cls: string, section: string) => `${cls.toLowerCase()}||${section.toLowerCase()}`;
    const countMap   = new Map(studentCounts.map((c) => [key(c.class, c.section), c.count]));
    const teacherMap = new Map(assignments.map((a) => [key(a.class, a.section), a.teacherName]));
    const presentMap = new Map(breakdown.map((b) => [key(b.class, b.section), b.present]));
    const markedSet  = new Set(breakdown.filter((b) => b.total > 0).map((b) => key(b.class, b.section)));

    const rows = classes.flatMap((cls) =>
      cls.sections.map((section) => {
        const totalStudents = countMap.get(key(cls.name, section)) ?? 0;
        const present = presentMap.get(key(cls.name, section)) ?? 0;
        return {
          class: cls.name,
          section,
          classTeacherName: teacherMap.get(key(cls.name, section)),
          totalStudents,
          present,
          absent: Math.max(totalStudents - present, 0),
          marked: markedSet.has(key(cls.name, section)),
        };
      })
    );

    rows.sort((a, b) => a.class.localeCompare(b.class, undefined, { numeric: true }) || a.section.localeCompare(b.section));

    const totals = rows.reduce(
      (acc, r) => {
        acc.totalClasses += 1;
        acc.totalStudents += r.totalStudents;
        acc.totalPresent += r.present;
        acc.totalAbsent += r.absent;
        return acc;
      },
      { totalClasses: 0, totalStudents: 0, totalPresent: 0, totalAbsent: 0 },
    );

    // Today's attendance %: the same formula as attendanceRepository.getSummary
    // (present + late + half day over every record saved), so the laptop card,
    // the phone home and the assistant all show one number (audit 1.4).
    const records = breakdown.reduce((s, b) => s + b.total, 0);
    const presentRecords = breakdown.reduce((s, b) => s + b.present, 0);
    const attendanceRate = records > 0 ? Math.round((presentRecords / records) * 100) : null;

    return { date: targetDate, classes: rows, totals: { ...totals, attendanceRate }, nonSchoolDay };
  },

  /** Principal/Admin Attendance page — Teachers tab. Every active teacher in
   *  the roster, cross-referenced against the staff QR check-in log for the
   *  given date (same "present" definition used elsewhere — see
   *  principalRepository.countPresentTeachersToday). Teachers with no
   *  check-in record for the date read as absent. */
  async getTeacherOverview(rawQuery: unknown, ctx: AuthContext): Promise<TeacherAttendanceOverview> {
    const { date } = overviewSchema.parse(rawQuery);
    const targetDate = date ?? attendanceRepository.todayString();

    const [teachers, employees, records] = await Promise.all([
      Teacher.find({ schoolId: ctx.schoolId, isDeleted: false })
        .select('employeeId fullName department')
        .lean<{ _id: unknown; employeeId: string; fullName: string; department?: string }[]>(),
      // Non-teaching staff (support staff, admins, helpers, drivers…) live in the
      // Employee collection — the Staff view covers them as well as teachers.
      Employee.find({ schoolId: ctx.schoolId, isDeleted: false, status: 'active' })
        .select('employeeId fullName department designation role')
        .lean<{ _id: unknown; employeeId: string; fullName: string; department?: string; designation?: string; role?: string }[]>(),
      StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date: targetDate })
        .select('employeeId status')
        .lean<{ employeeId: string; status: StaffAttendanceStatus }[]>(),
    ]);

    const statusByEmployeeId = new Map(records.map((r) => [r.employeeId, r.status]));
    const teacherEmployeeIds = new Set(teachers.map((t) => t.employeeId));

    const teacherRows = teachers.map((t) => ({
      teacherId: String(t._id),
      employeeId: t.employeeId,
      fullName: t.fullName,
      department: t.department,
      kind: 'teacher' as const,
      designation: 'Teacher',
      status: statusByEmployeeId.get(t.employeeId) ?? ('absent' as const),
    }));
    // Employees mirrored from a Teacher (same employeeId) or tagged as teacher are
    // already counted above — only genuinely non-teaching staff are added here.
    const otherRows = employees
      .filter((e) => !teacherEmployeeIds.has(e.employeeId) && e.role !== 'teacher')
      .map((e) => ({
        teacherId: String(e._id),
        employeeId: e.employeeId,
        fullName: e.fullName,
        department: e.department,
        kind: 'staff' as const,
        designation: e.designation,
        status: statusByEmployeeId.get(e.employeeId) ?? ('absent' as const),
      }));

    const rows = [...teacherRows, ...otherRows].sort((a, b) => a.fullName.localeCompare(b.fullName));

    const present = rows.filter((r) => r.status === 'present' || r.status === 'late' || r.status === 'half_day').length;

    return {
      date: targetDate,
      teachers: rows,
      totals: { totalTeachers: rows.length, present, absent: rows.length - present },
    };
  },
};
