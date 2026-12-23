import { attendanceRepository } from '../attendance/attendance.repository';
import { Student, IStudent } from '../students/student.model';
import { communicationEngineService } from './communication-engine.service';
import { sendAttendanceNotificationsSchema } from './communication-engine.validation';
import { SendRecipientInput } from './communication-core';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import { ConflictError } from '../../middlewares/errorHandler';
import { Attendance } from '../attendance/attendance.model';
import { BulkSendJob } from './bulk-send-job.model';
import { BulkSendJobItem } from './bulk-send-job-item.model';
import { NotificationType } from './notification-types';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { logger } from '../../lib/logger';
import { eq } from '../../lib/mongo-eq';

export interface BulkSendSummary {
  jobId: string | null;
  totalStudents: number;
  sent: number;
  failed: number;
  skipped: number;
  /** Parents who had been told about an absence that was then corrected, and were sent an apology. */
  corrections?: number;
  /** PROCESSING means counts above are still filling in — poll GET /communication/jobs/:jobId. */
  status: 'PROCESSING' | 'COMPLETED';
}

export interface AttendanceSendStatus {
  /** True once every absent child's parent has been told (and every corrected
   *  absence apologised for) — the "Send Reminder" button should stay disabled.
   *  It turns false again when a later save marks more children absent. */
  alreadySent: boolean;
  /** Absent children whose parents have not been told yet. */
  pendingNew: number;
  /** Children told absent who are now marked present, awaiting the apology. */
  pendingCorrections: number;
  jobId: string | null;
  status: 'PROCESSING' | 'COMPLETED' | null;
  sent: number;
  failed: number;
  skipped: number;
}

type ToldState = 'ATTENDANCE_ABSENT' | 'ATTENDANCE_CORRECTION';

/**
 * What each parent was last told about this date, per student: the newest
 * absence alert or correction that went out (or is still going out). A send
 * that failed or was skipped (no phone, outside working hours, channel off)
 * does not count, so the next save tries that parent again.
 */
async function loadToldState(schoolId: string, date: string): Promise<{ state: Map<string, ToldState>; latestJobId: string | null; latestStatus: 'PROCESSING' | 'COMPLETED' | null; counts: { sent: number; failed: number; skipped: number } }> {
  const jobs = await BulkSendJob.find({
    schoolId, contextDate: eq(date), notificationType: { $in: ['ATTENDANCE_ABSENT', 'ATTENDANCE_CORRECTION'] },
  }).select('_id notificationType status sent failed skipped createdAt').sort({ createdAt: 1 }).lean();
  const state = new Map<string, ToldState>();
  if (!jobs.length) return { state, latestJobId: null, latestStatus: null, counts: { sent: 0, failed: 0, skipped: 0 } };

  const typeByJob = new Map(jobs.map((j) => [String(j._id), j.notificationType as ToldState]));
  const items = await BulkSendJobItem.find({ jobId: { $in: [...typeByJob.keys()] }, status: { $in: ['PENDING', 'PROCESSING', 'SENT'] } })
    .select('jobId recipient.studentId createdAt').sort({ createdAt: 1 }).lean();
  for (const it of items) {
    const sid = (it.recipient as { studentId?: string } | undefined)?.studentId;
    const type = typeByJob.get(it.jobId);
    if (sid && type) state.set(sid, type);
  }
  const latest = jobs[jobs.length - 1];
  const counts = jobs.reduce((c, j) => ({ sent: c.sent + (j.sent ?? 0), failed: c.failed + (j.failed ?? 0), skipped: c.skipped + (j.skipped ?? 0) }), { sent: 0, failed: 0, skipped: 0 });
  return { state, latestJobId: String(latest._id), latestStatus: latest.status === 'PROCESSING' ? 'PROCESSING' : 'COMPLETED', counts };
}

/**
 * Who needs a message now. Children marked absent whose parents were not
 * told (or were last told "present after all") get the absence alert;
 * children whose parents were told "absent" but who are now marked anything
 * else get one apology. Pure, so the rules are testable on their own.
 */
export function planAbsentSync(
  records: Array<{ studentId: string; status: string }>,
  told: Map<string, ToldState>,
): { newAbsent: string[]; corrected: string[] } {
  const newAbsent: string[] = [];
  const corrected: string[] = [];
  for (const r of records) {
    const last = told.get(r.studentId);
    if (r.status === 'absent') {
      if (last !== 'ATTENDANCE_ABSENT') newAbsent.push(r.studentId);
    } else if (last === 'ATTENDANCE_ABSENT') {
      corrected.push(r.studentId);
    }
  }
  return { newAbsent, corrected };
}

async function buildRecipients(
  schoolId: string,
  date: string,
  rows: Array<{ studentId: string; class: string; section: string }>,
): Promise<SendRecipientInput[]> {
  if (!rows.length) return [];
  const students = await Student.find({ _id: { $in: rows.map((r) => r.studentId) }, schoolId }).lean<IStudent[]>();
  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const recipients: SendRecipientInput[] = [];
  for (const record of rows) {
    const student = studentById.get(record.studentId);
    if (!student) continue; // attendance row without a matching student
    recipients.push({
      studentId: record.studentId,
      recipientName: student.fullName,
      parentName: student.fatherName || student.motherName,
      phone: student.parentPhone || student.alternatePhone,
      templateData: {
        student_name: student.fullName,
        class: record.class,
        section: record.section,
        // Meta-approved "student_absent_alert" template's {{2}} expects
        // class + section combined — see providers/meta-template-map.ts.
        class_section: `${record.class} - ${record.section}`,
        date,
      },
    });
  }
  return recipients;
}

interface SyncPlan {
  absent: SendRecipientInput[];
  corrections: SendRecipientInput[];
  hadEarlierRun: boolean;
  told: Awaited<ReturnType<typeof loadToldState>>;
}

async function plan(schoolId: string, date: string, cls?: string, section?: string): Promise<SyncPlan> {
  const query: Record<string, unknown> = { schoolId, date: eq(date), isDeleted: false };
  if (cls) query.class = eq(cls);
  if (section) query.section = eq(section);
  const [records, told] = await Promise.all([
    Attendance.find(query).select('studentId status class section').lean<Array<{ studentId: string; status: string; class: string; section: string }>>(),
    loadToldState(schoolId, date),
  ]);
  const { newAbsent, corrected } = planAbsentSync(records, told.state);
  const byId = new Map(records.map((r) => [r.studentId, r]));
  const [absent, corrections] = await Promise.all([
    buildRecipients(schoolId, date, newAbsent.map((id) => byId.get(id)!)),
    buildRecipients(schoolId, date, corrected.map((id) => byId.get(id)!)),
  ]);
  return { absent, corrections, hadEarlierRun: told.latestJobId !== null, told };
}

async function enqueue(type: NotificationType, recipients: SendRecipientInput[], date: string, ctx: AuthContext, cls?: string, section?: string): Promise<string | null> {
  if (!recipients.length) return null;
  const { jobId, totalRecipients } = await communicationEngineService.sendBulk({
    schoolId: ctx.schoolId,
    notificationType: type,
    recipients,
    createdBy: ctx.displayName,
    createdByUserId: ctx.userId,
    ip: ctx.ip,
    contextDate: date,
    contextClass: cls,
    contextSection: section,
  });
  auditService.log({
    userId: ctx.userId,
    userDisplayName: ctx.displayName,
    action: 'notification.bulk_sent',
    resource: 'notification_log',
    resourceId: jobId,
    details: { notificationType: type, date, class: cls, section, totalStudents: totalRecipients },
    ip: ctx.ip,
    schoolId: ctx.schoolId,
  });
  return jobId;
}

// One sync at a time per school+date, so two saves a second apart cannot both
// decide the same parent still needs telling and message them twice.
const inFlight = new Map<string, Promise<unknown>>();
function serialized<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = inFlight.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  inFlight.set(key, next);
  void next.finally(() => { if (inFlight.get(key) === next) inFlight.delete(key); }).catch(() => undefined);
  return next;
}

async function runSync(date: string, ctx: AuthContext, cls?: string, section?: string): Promise<BulkSendSummary & { hadEarlierRun: boolean }> {
  const p = await plan(ctx.schoolId, date, cls, section);
  const absentJob = await enqueue('ATTENDANCE_ABSENT', p.absent, date, ctx, cls, section);
  const correctionJob = await enqueue('ATTENDANCE_CORRECTION', p.corrections, date, ctx, cls, section);
  const jobId = absentJob ?? correctionJob;
  return {
    jobId,
    totalStudents: p.absent.length,
    corrections: p.corrections.length,
    sent: 0, failed: 0, skipped: 0,
    status: jobId ? 'PROCESSING' : 'COMPLETED',
    hadEarlierRun: p.hadEarlierRun,
  };
}

export const attendanceNotificationService = {
  /**
   * "Send Absent Notifications" — tells the parent of every child marked
   * absent whose parent has not been told yet, and sends a one-line apology
   * to parents told "absent" about a child since marked present. Each parent
   * is told once per change, however many times the class is saved, so a
   * teacher who corrects the register at 8:20 reaches the parents of the
   * children newly absent instead of being refused. Called from
   * POST /communication/attendance/send and, when attendanceAutoNotify is on,
   * after every attendance save.
   */
  async sendAbsentNotifications(rawInput: unknown, ctx: AuthContext): Promise<BulkSendSummary> {
    const input = sendAttendanceNotificationsSchema.parse(rawInput);
    const date = input.date ?? attendanceRepository.todayString();
    const result = await serialized(`${ctx.schoolId}|${date}`, () => runSync(date, ctx, input.class, input.section));
    if (!result.jobId && result.hadEarlierRun) {
      throw new ConflictError('Absent notifications for this date have already been sent');
    }
    const { hadEarlierRun: _ignored, ...summary } = result;
    return summary;
  },

  /**
   * The absent alert for today, from the broadcast card: the same alert and
   * the same once-per-parent rule as the teacher's button, limited to the
   * children ticked (all absent children when none are given). Parents already
   * told today are left out and counted.
   */
  async sendAbsentToStudents(studentIds: string[] | undefined, ctx: AuthContext): Promise<{ jobId: string | null; totalStudents: number; alreadyTold: number }> {
    const date = attendanceRepository.todayString();
    return serialized(`${ctx.schoolId}|${date}`, async () => {
      const p = await plan(ctx.schoolId, date);
      const wanted = studentIds?.length ? new Set(studentIds) : null;
      const absent = wanted ? p.absent.filter((r) => r.studentId && wanted.has(r.studentId)) : p.absent;
      const told = [...p.told.state.entries()].filter(([id, t]) => t === 'ATTENDANCE_ABSENT' && (!wanted || wanted.has(id))).length;
      const jobId = await enqueue('ATTENDANCE_ABSENT', absent, date, ctx);
      return { jobId, totalStudents: absent.length, alreadyTold: told };
    });
  },

  /**
   * After a single-record change (a correction, a half-day, a re-mark), bring
   * parents up to date — but only when the school sends these automatically,
   * or when parents of this date were already messaged (so a correction is
   * never left standing). Never throws: attendance saving must not fail
   * because a message could not go out.
   */
  async syncAfterChange(date: string, cls: string, section: string, ctx: AuthContext): Promise<void> {
    try {
      const settings = await schoolSettingsService.getSettings(ctx.schoolId);
      const auto = settings.communicationSettings?.attendanceAutoNotify === true;
      if (!auto) {
        const earlier = await BulkSendJob.exists({ schoolId: ctx.schoolId, contextDate: eq(date), notificationType: 'ATTENDANCE_ABSENT' });
        if (!earlier) return;
      }
      await serialized(`${ctx.schoolId}|${date}`, () => runSync(date, ctx, cls, section));
    } catch (err) {
      logger.error('Attendance parent sync failed', { date, class: cls, section, err });
    }
  },

  /**
   * Lets the teacher UI ask up front whether every parent is already up to
   * date for this class and date, and how many would be messaged now.
   */
  async getSendStatus(rawInput: unknown, ctx: AuthContext): Promise<AttendanceSendStatus> {
    const input = sendAttendanceNotificationsSchema.parse(rawInput);
    const date = input.date ?? attendanceRepository.todayString();
    const p = await plan(ctx.schoolId, date, input.class, input.section);
    const nothingToSend = p.absent.length === 0 && p.corrections.length === 0;
    return {
      alreadySent: p.hadEarlierRun && nothingToSend,
      pendingNew: p.absent.length,
      pendingCorrections: p.corrections.length,
      jobId: p.told.latestJobId,
      status: p.told.latestStatus,
      ...p.told.counts,
    };
  },
};
