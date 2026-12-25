import cron from 'node-cron';
import { logger } from '../../lib/logger';
import { withLeaderLock } from '../../lib/redis-lock';
import { SchoolSettings } from '../school-settings/school-settings.model';
import { Notification } from '../notifications/notification.model';
import { notificationService } from '../notifications/notification.service';
import { SchoolClass } from '../school-classes/school-class.model';
import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { SchoolEvent } from '../events/event.model';
import { Attendance } from './attendance.model';
import { attendanceRepository } from './attendance.repository';
import type { AuthContext } from '../../lib/auth-context';
import { classKey, extraMarkersByClass } from './attendance-access';

const LEADER_LOCK_KEY = 'locks:attendance-9am-reminder';
const LEADER_LOCK_TTL_SECONDS = 600;

const SYSTEM_SENDER = { userId: 'system', displayName: 'SchoolOS AI', role: 'system' } as const;

/** True on Sundays and on any school-wide holiday event covering `dateKey` (YYYY-MM-DD).
 *  A cancelled holiday does not close the school. A draft one does: older holidays were saved as drafts and never published. */
export async function isNonSchoolDay(schoolId: string, dateKey: string): Promise<boolean> {
  // Day of week from the calendar date itself (no timezone drift).
  if (new Date(`${dateKey}T00:00:00Z`).getUTCDay() === 0) return true;
  const dayStart = new Date(`${dateKey}T00:00:00.000Z`);
  const dayEnd = new Date(`${dateKey}T23:59:59.999Z`);
  const holiday = await SchoolEvent.exists({
    schoolId,
    isDeleted: false,
    eventType: 'holiday',
    status: { $ne: 'cancelled' },
    startDate: { $lte: dayEnd },
    endDate: { $gte: dayStart },
  });
  return !!holiday;
}

/**
 * Class-sections with no attendance saved for `dateKey`, plus each
 * class-section's class teacher (Teacher id). Shared by the 9 AM job and the
 * principal's "Remind all" button.
 */
export async function findUnmarkedClasses(schoolId: string, dateKey: string) {
  const [classes, assignments, markedGroups, extra] = await Promise.all([
    SchoolClass.find({ schoolId }).select('name sections').lean<{ name: string; sections: string[] }[]>(),
    ClassTeacherAssignment.find({ schoolId }).lean<{ class: string; section: string; teacherId: string }[]>(),
    Attendance.aggregate<{ _id: { class: string; section: string } }>([
      { $match: { schoolId, date: dateKey, isDeleted: false } },
      { $group: { _id: { class: '$class', section: '$section' } } },
    ]),
    extraMarkersByClass(schoolId, dateKey),
  ]);

  const key = classKey;
  const marked = new Set(markedGroups.map((g) => key(g._id.class, g._id.section)));
  const teacherByClass = new Map(assignments.map((a) => [key(a.class, a.section), a.teacherId]));
  // Everyone who should mark each class today: its class teacher, the teacher
  // covering its first period and any teacher the principal appointed.
  const markersByClass = new Map<string, string[]>();
  for (const [k, t] of teacherByClass) markersByClass.set(k, [t]);
  for (const [k, list] of extra) {
    markersByClass.set(k, [...new Set([...(markersByClass.get(k) ?? []), ...list.map((x) => x.teacherId)])]);
  }

  // The class list, plus any class that has a class teacher or someone due to
  // mark it today: a school that never filled in its class list still gets reminders.
  const all = new Map<string, { class: string; section: string }>();
  for (const c of classes) for (const s of c.sections) all.set(key(c.name, s), { class: c.name, section: s });
  for (const a of assignments) if (!all.has(key(a.class, a.section))) all.set(key(a.class, a.section), { class: a.class, section: a.section });
  for (const [k, list] of extra) {
    if (!all.has(k) && list[0]) all.set(k, { class: list[0].class, section: list[0].section });
  }
  const unmarked = [...all.values()]
    .filter((c) => !marked.has(key(c.class, c.section)))
    .sort((a, b) => a.class.localeCompare(b.class, undefined, { numeric: true }) || a.section.localeCompare(b.section));
  return { unmarked, teacherByClass, markersByClass, key };
}

/**
 * 9 AM IST check. For every real school that is in session today, finds the
 * class-sections whose attendance has not been marked yet and
 *   - nudges each such class's class teacher to mark it, and
 *   - tells the principal / incharge / admin which classes are still unmarked.
 * One reminder per class teacher / school per day (dateKey in the payload makes
 * a re-run or a restart harmless). Exported for manual runs.
 */
export async function runAttendanceReminders(
  now = new Date(),
): Promise<{ schools: number; teachersReminded: number; principalsNotified: number }> {
  const dateKey = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const schools = await SchoolSettings.find({ isTestTenant: false })
    .select('schoolId')
    .lean<{ schoolId: string }[]>();

  let teachersReminded = 0;
  let principalsNotified = 0;

  for (const { schoolId } of schools) {
    try {
      if (await isNonSchoolDay(schoolId, dateKey)) continue;

      const { unmarked, markersByClass, key } = await findUnmarkedClasses(schoolId, dateKey);
      if (unmarked.length === 0) continue;

      const ctx: AuthContext = { ...SYSTEM_SENDER, schoolId };

      // 1) Each class teacher (and first-period substitute / appointed teacher) gets their class(es).
      const perTeacher = new Map<string, string[]>();
      for (const c of unmarked) {
        for (const teacherId of markersByClass.get(key(c.class, c.section)) ?? []) {
          const list = perTeacher.get(teacherId) ?? [];
          list.push(`${c.class}-${c.section}`);
          perTeacher.set(teacherId, list);
        }
      }
      for (const [teacherId, labels] of perTeacher) {
        const already = await Notification.exists({
          schoolId, type: 'attendance_reminder', 'payload.kind': 'teacher_9am',
          'payload.dateKey': dateKey, 'payload.teacherId': teacherId,
        });
        if (already) continue;
        const res = await notificationService.sendToTeachers({
          teacherIds: [teacherId],
          type: 'attendance_reminder',
          title: 'Please mark attendance',
          body: `Attendance for ${labels.join(', ')} has not been marked yet today. Please mark it now.`,
          payload: { kind: 'teacher_9am', dateKey, teacherId, classes: labels },
          priority: 'high',
        }, ctx);
        teachersReminded += res.sent;
      }

      // 2) Principal / incharge / admin get one summary of every unmarked class.
      const principalAlready = await Notification.exists({
        schoolId, type: 'attendance_reminder', 'payload.kind': 'principal_9am', 'payload.dateKey': dateKey,
      });
      if (!principalAlready) {
        const labels = unmarked.map((c) => `${c.class}-${c.section}`);
        const shown = labels.slice(0, 15).join(', ');
        const more = labels.length > 15 ? ` and ${labels.length - 15} more` : '';
        await notificationService.sendToApprovers({
          type: 'attendance_reminder',
          title: `Attendance not marked: ${labels.length} class${labels.length > 1 ? 'es' : ''}`,
          body: `Attendance is still pending for ${shown}${more}.`,
          payload: { kind: 'principal_9am', dateKey, classes: labels },
        }, ctx);
        principalsNotified += 1;
      }
    } catch (err) {
      logger.error('[AttendanceReminder] School run failed', { schoolId, err });
    }
  }

  return { schools: schools.length, teachersReminded, principalsNotified };
}

/** Mon–Sat 09:00 IST (Sundays and school holidays are skipped inside the run). */
export function startAttendanceReminderScheduler(): void {
  cron.schedule('0 9 * * 1-6', () => {
    withLeaderLock(LEADER_LOCK_KEY, LEADER_LOCK_TTL_SECONDS, async () => {
      const result = await runAttendanceReminders();
      logger.info('[AttendanceReminder] Run complete', { ...result, date: attendanceRepository.todayString() });
    }).catch((err) => logger.error('[AttendanceReminder] Scheduled run failed', { err }));
  }, { timezone: 'Asia/Kolkata' });
  logger.info('[AttendanceReminder] Scheduler registered (Mon-Sat 09:00 IST)');
}
