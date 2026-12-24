import { z } from 'zod';
import { AttendanceMarker, IAttendanceMarker } from './attendance-marker.model';
import { attendanceRepository } from './attendance.repository';
import { classKey, dutiesForTeacher, extraMarkersByClass, MarkReason, teacherForUser } from './attendance-access';
import { Teacher } from '../teachers/teacher.model';
import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { Attendance } from './attendance.model';
import { notificationService } from '../notifications/notification.service';
import { auditService } from '../audit/audit.service';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import type { AuthContext } from '../../lib/auth-context';
import { eq } from '../../lib/mongo-eq';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD');

export const appointMarkerSchema = z.object({
  class: z.string().trim().min(1),
  section: z.string().trim().min(1),
  teacherId: z.string().trim().min(1),
  dateFrom: day.optional(),
  dateTo: day.optional(),
  note: z.string().trim().max(300).optional(),
});

const listSchema = z.object({ date: day.optional(), class: z.string().trim().optional(), section: z.string().trim().optional() });

const registerPath = (cls: string, section: string) => `/teacher/attendance/${encodeURIComponent(cls)}/${encodeURIComponent(section)}`;

function dayLabel(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export const attendanceMarkerService = {
  /** Principal appoints a teacher to mark a class for a day (default today) or a run of days. */
  async appoint(rawInput: unknown, ctx: AuthContext): Promise<IAttendanceMarker> {
    const input = appointMarkerSchema.parse(rawInput);
    const today = attendanceRepository.todayString();
    const dateFrom = input.dateFrom ?? today;
    const dateTo = input.dateTo ?? dateFrom;
    if (dateTo < dateFrom) throw new ValidationError('The end date is before the start date');
    if (dateTo < today) throw new ValidationError('Those days are already over');
    const span = (new Date(`${dateTo}T00:00:00Z`).getTime() - new Date(`${dateFrom}T00:00:00Z`).getTime()) / 86_400_000;
    if (span > 62) throw new ValidationError('Appoint for at most two months at a time');

    const teacher = await Teacher.findOne({ _id: eq(input.teacherId), schoolId: ctx.schoolId, isDeleted: false }).select('fullName').lean<{ _id: unknown; fullName: string }>();
    if (!teacher) throw new NotFoundError('Teacher');

    // One appointment per teacher, class and start day: appointing again replaces it.
    await AttendanceMarker.updateMany(
      { schoolId: ctx.schoolId, class: eq(input.class), section: eq(input.section), teacherId: eq(input.teacherId), dateFrom: eq(dateFrom), revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedBy: ctx.displayName } },
    );
    const marker = await AttendanceMarker.create({
      schoolId: ctx.schoolId, class: input.class, section: input.section, dateFrom, dateTo,
      teacherId: input.teacherId, teacherName: teacher.fullName, note: input.note,
      appointedBy: ctx.displayName, appointedByUserId: ctx.userId,
    });

    const when = dateFrom === dateTo ? dayLabel(dateFrom) : `${dayLabel(dateFrom)} to ${dayLabel(dateTo)}`;
    await notificationService.sendToTeachers({
      teacherIds: [input.teacherId],
      type: 'attendance_reminder',
      title: `Mark attendance: Class ${input.class}-${input.section}`,
      body: `${ctx.displayName} has asked you to mark attendance for Class ${input.class}-${input.section} on ${when}.${input.note ? ` Note: ${input.note}` : ''}`,
      payload: { kind: 'appointed', class: input.class, section: input.section, dateFrom, dateTo, actionPath: registerPath(input.class, input.section) },
      priority: 'high',
    }, ctx).catch(() => undefined);

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'attendance.marker_appointed', resource: 'attendance', resourceId: String(marker._id),
      details: { class: input.class, section: input.section, teacherId: input.teacherId, dateFrom, dateTo }, ip: ctx.ip, schoolId: ctx.schoolId,
    });
    return marker;
  },

  async revoke(id: string, ctx: AuthContext): Promise<IAttendanceMarker> {
    const marker = await AttendanceMarker.findOneAndUpdate(
      { _id: eq(id), schoolId: ctx.schoolId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date(), revokedBy: ctx.displayName } },
      { new: true },
    );
    if (!marker) throw new NotFoundError('Appointment');
    await notificationService.sendToTeachers({
      teacherIds: [marker.teacherId],
      type: 'attendance_reminder',
      title: `No longer needed: Class ${marker.class}-${marker.section} attendance`,
      body: `You no longer need to mark attendance for Class ${marker.class}-${marker.section}.`,
      payload: { kind: 'appointment_removed', class: marker.class, section: marker.section },
    }, ctx).catch(() => undefined);
    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'attendance.marker_revoked', resource: 'attendance', resourceId: id,
      details: { class: marker.class, section: marker.section, teacherId: marker.teacherId }, ip: ctx.ip, schoolId: ctx.schoolId,
    });
    return marker;
  },

  /**
   * Who will mark each class on a day (principal view): the class teacher,
   * the first-period substitute and any appointed teacher.
   */
  async list(rawQuery: unknown, ctx: AuthContext) {
    const q = listSchema.parse(rawQuery);
    const date = q.date ?? attendanceRepository.todayString();
    const [extra, appointments, classTeachers] = await Promise.all([
      extraMarkersByClass(ctx.schoolId, date),
      AttendanceMarker.find({ schoolId: ctx.schoolId, dateFrom: { $lte: date }, dateTo: { $gte: date }, revokedAt: { $exists: false } })
        .lean<Array<IAttendanceMarker & { _id: unknown }>>(),
      ClassTeacherAssignment.find({ schoolId: ctx.schoolId }).select('class section teacherId').lean<Array<{ class: string; section: string; teacherId: string }>>(),
    ]);
    const teacherIds = [...new Set([...classTeachers.map((c) => c.teacherId), ...[...extra.values()].flat().map((x) => x.teacherId)])];
    const names = new Map(
      (await Teacher.find({ _id: { $in: teacherIds }, schoolId: ctx.schoolId }).select('fullName').lean<Array<{ _id: unknown; fullName: string }>>())
        .map((t) => [String(t._id), t.fullName]),
    );
    const want = q.class && q.section ? classKey(q.class, q.section) : null;
    const keys = new Set([...classTeachers.map((c) => classKey(c.class, c.section)), ...extra.keys()]);
    const rows = [...keys].filter((k) => !want || k === want).map((k) => {
      const ct = classTeachers.find((c) => classKey(c.class, c.section) === k);
      const first = (extra.get(k) ?? [])[0];
      const [cls, section] = ct ? [ct.class, ct.section] : [first.class, first.section];
      return {
        class: cls, section,
        classTeacher: ct ? { teacherId: ct.teacherId, name: names.get(ct.teacherId) ?? '' } : null,
        others: (extra.get(k) ?? []).map((x) => {
          const appt = x.reason === 'appointed'
            ? appointments.find((a) => a.teacherId === x.teacherId && classKey(a.class, a.section) === k)
            : undefined;
          return {
            teacherId: x.teacherId, name: names.get(x.teacherId) ?? '', reason: x.reason as MarkReason,
            appointmentId: appt ? String(appt._id) : x.reason === 'appointed' ? '' : undefined,
            // The last day of a run of days ("till Friday"), shown next to the name.
            ...(appt && appt.dateTo !== date ? { dateTo: appt.dateTo } : {}),
          };
        }),
      };
    });
    return { date, classes: rows };
  },

  /** The signed-in teacher's attendance duties for a day, marked or not. */
  async myDuties(rawQuery: unknown, ctx: AuthContext) {
    const date = listSchema.parse(rawQuery).date ?? attendanceRepository.todayString();
    const teacher = await teacherForUser(ctx);
    if (!teacher) return { date, duties: [] };
    const duties = await dutiesForTeacher(ctx.schoolId, String(teacher._id), date);
    if (!duties.length) return { date, duties: [] };
    const marked = await Attendance.aggregate<{ _id: { class: string; section: string }; n: number }>([
      { $match: { schoolId: ctx.schoolId, date, isDeleted: false, $or: duties.map((d) => ({ class: d.class, section: d.section })) } },
      { $group: { _id: { class: '$class', section: '$section' }, n: { $sum: 1 } } },
    ]);
    const done = new Map(marked.map((m) => [classKey(m._id.class, m._id.section), m.n]));
    return {
      date,
      duties: duties.map((d) => ({ ...d, marked: (done.get(classKey(d.class, d.section)) ?? 0) > 0, path: registerPath(d.class, d.section) })),
    };
  },
};
