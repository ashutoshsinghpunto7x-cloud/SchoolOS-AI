import { personalityEvaluationService } from '../personality-evaluation/personality-evaluation.service';
import QRCode from 'qrcode';
import { User } from '../users/user.model';
import { studentRepository } from '../students/student.repository';
import { attendanceRepository } from '../attendance/attendance.repository';
import { feeRepository } from '../fees/fee.repository';
import { marksRepository } from '../marks/marks.repository';
import { examRepository } from '../exams/exam.repository';
import { timetableRepository } from '../timetable/timetable.repository';
import { periodSlotRepository } from '../timetable/timetable.period.repository';
import { eventRepository } from '../events/event.repository';
import { schoolPostService, toPostView, SchoolPostView } from '../school-posts/school-post.service';
import { termReportCardRepository } from '../term-report-cards/term-report-card.repository';
import { reportCardTemplateRepository } from '../report-card-templates/report-card-template.repository';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { env } from '../../config/env';
import { classTeacherRepository } from '../classes/class-teacher.repository';
import { teacherRepository } from '../teachers/teacher.repository';
import { feePaymentRepository } from '../fees/fee.payment.repository';
import { feeService } from '../fees/fee.service';
import { translationService, type TextLanguage, type TextTranslation } from '../translations/translation.service';
import { SchoolEvent } from '../events/event.model';
import { HomeworkDone } from './homework-done.model';
import { parentPaymentService } from './parent-payment.service';
import { academicYearStart, feeLabel, isOpenHomework, type Both } from './parent-text.util';
import { NotFoundError, ForbiddenError } from '../../middlewares/errorHandler';
import { AuthContext } from '../../lib/auth-context';
import type { IStudent } from '../students/student.model';
import type { ISchoolPost } from '../school-posts/school-post.model';
import type { ISchoolEvent } from '../events/event.model';
import type { AttendanceStatus } from '../attendance/attendance.model';
import type { IFeeRecord, PaymentMode } from '../fees/fee.model';
import type { ITermReportCard } from '../term-report-cards/term-report-card.model';
import type { IReportCardTemplate } from '../report-card-templates/report-card-template.model';
import type { ISchoolSettings } from '../school-settings/school-settings.model';

// ── Response shapes — mirrored on the frontend in
// apps/web/src/features/parent-workspace/types.ts. Not lifted into
// @schoolos/types since nothing else consumes them yet. ─────────────────────

// A field ending in `Hi` is the Hindi of the field beside it; it repeats the original
// when no Hindi is known.

export interface ChildRef {
  _id: string;
  name: string;
  nameHi: string;
  grade: string;
  section: string;
}

export interface ChildSummary extends ChildRef {
  rollNumber?: string;
  gender?: 'male' | 'female' | 'other';
  photoUrl?: string;
  /** `not_marked` until the teacher takes attendance, and on days off. */
  status: 'present' | 'late' | 'absent' | 'leave' | 'not_marked';
  /** When the teacher marked the child, e.g. "8:17 AM". Not the time at the gate. */
  markedAt?: string;
  attendancePercent: number;
  homeworkLeft: number;
}

export interface ScheduleEntry {
  _id: string;
  startTime: string;
  endTime: string;
  subject: string;
  subjectHi: string;
  room?: string;
  teacher?: string;
  teacherHi?: string;
  isCurrent: boolean;
  isDone: boolean;
}

export interface SubjectSnapshot {
  subject: string;
  subjectHi: string;
  percent: number;
  trend: 'up' | 'steady' | 'down';
}

/** The fee card on the home screen, over all children together. */
export interface FeesDue {
  /** Due by the end of this month, or earlier. */
  total: number;
  childIds: string[];
  /** Earliest due date among them, YYYY-MM-DD. */
  dueDate?: string;
  overdue: boolean;
}

export type NotificationItem = { _id: string; read: boolean } & (
  | { kind: 'post'; postKind: 'homework' | 'news' | 'activity'; title: string; translation?: TextTranslation; subject?: string; subjectHi?: string; date: string }
  | { kind: 'event'; event: FeedEventView }
  | { kind: 'fee'; amount: number }
  | { kind: 'attendance'; percent: number }
  | { kind: 'marks'; subject: string; subjectHi: string; percent: number }
);

export interface ParentWorkspaceBundle {
  parent: { _id: string; name: string; nameHi: string };
  school: { name: string; logoUrl?: string };
  children: ChildSummary[];
  fees: FeesDue;
  nextEvent: FeedEventView | null;
  schedule: ScheduleEntry[];
  subjects: SubjectSnapshot[];
  notifications: NotificationItem[];
}

/** Staff-only calendar entries (staff meetings and the like) must never reach a parent. */
function isParentFacing(event: ISchoolEvent): boolean {
  return event.audience.includes('parents') || event.audience.includes('all');
}

async function findParentEvents(schoolId: string, limit: number, days: number): Promise<ISchoolEvent[]> {
  // Over-fetch before filtering so staff-only entries don't use up the limit.
  const events = await eventRepository.findUpcoming(schoolId, 50, days);
  return events.filter(isParentFacing).slice(0, limit);
}

// The server runs on UTC; school days and period times are India time.
const IST = 'Asia/Kolkata';
const istDate = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: IST });

/** Weekday (1=Mon..7=Sun, as timetables store it) and HH:mm right now in India. */
function istClock(): { dayOfWeek: number; hhmm: string } {
  const shifted = new Date(Date.now() + 330 * 60_000);
  return { dayOfWeek: shifted.getUTCDay() || 7, hhmm: shifted.toISOString().slice(11, 16) };
}

const dayOf = (d: Date | string) => new Date(d).toISOString().slice(0, 10);

const toFeedEvent = (e: ISchoolEvent): FeedEventView => ({
  _id: String(e._id),
  eventType: e.eventType,
  title: e.title,
  description: e.description,
  location: e.location,
  translation: e.translation ?? undefined,
  startDate: dayOf(e.startDate),
  endDate: dayOf(e.endDate),
  startTime: e.isAllDay ? undefined : e.startTime,
});

async function translateEvents(events: ISchoolEvent[]): Promise<void> {
  await translationService.ensureTranslated(events, (id, translation) =>
    // null and missing both mean "none yet"; never overwrite one staff saved meanwhile.
    SchoolEvent.updateOne({ _id: id, translation: null }, { $set: { translation } }));
}

const firstNameOf = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Latest percent per subject and where it is heading against the result before it. */
function subjectSnapshots(
  records: { subjectName: string; percentage?: number; enteredAt: Date }[],
  hindiOf: (label: string) => string,
): SubjectSnapshot[] {
  const bySubject = new Map<string, number[]>();
  const oldestFirst = [...records].sort((a, b) => new Date(a.enteredAt).getTime() - new Date(b.enteredAt).getTime());
  for (const m of oldestFirst) {
    if (typeof m.percentage !== 'number') continue;
    bySubject.set(m.subjectName, [...(bySubject.get(m.subjectName) ?? []), m.percentage]);
  }
  return [...bySubject].map(([subject, percents]) => {
    const latest = percents[percents.length - 1];
    const change = percents.length > 1 ? latest - percents[percents.length - 2] : 0;
    return {
      subject,
      subjectHi: hindiOf(subject),
      percent: Math.round(latest),
      trend: change > 2 ? 'up' : change < -2 ? 'down' : 'steady',
    };
  });
}

const isUnpaid = (f: IFeeRecord) => f.balance > 0 && f.status !== 'waived';

/** Last day of the month `today` is in. Fees after it are not asked for yet. */
function monthEnd(today: string): string {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function feesDue(fees: IFeeRecord[], today: string): FeesDue {
  const due = fees.filter((f) => isUnpaid(f) && dayOf(f.dueDate) <= monthEnd(today));
  const dueDate = due.map((f) => dayOf(f.dueDate)).sort()[0];
  return {
    total: Math.round(due.reduce((s, f) => s + f.balance, 0) * 100) / 100,
    childIds: [...new Set(due.map((f) => f.studentId))],
    dueDate,
    overdue: !!dueDate && dueDate < today,
  };
}

// ── School feed (homework, news, activities) ─────────────────────────────────

export interface FeedEventView {
  _id: string;
  eventType: string;
  title: string;
  description?: string;
  location?: string;
  translation?: TextTranslation;
  startDate: string;
  endDate: string;
  startTime?: string;
}

export type ParentPostView = SchoolPostView & { subjectHi?: string; createdByNameHi: string };

export interface SchoolFeedBundle {
  child: ChildRef;
  homework: (ParentPostView & { open: boolean; done: boolean })[];
  news: ParentPostView[];
  activities: ParentPostView[];
  events: FeedEventView[];
}

// ── Contact ──────────────────────────────────────────────────────────────────

export interface ContactsBundle {
  classTeacher: { name: string; nameHi: string; phone?: string } | null;
  school: { name: string; phone?: string; opens: string; closes: string };
}

// ── Academics ────────────────────────────────────────────────────────────────

export interface ExamSubjectResult {
  subject: string;
  subjectHi: string;
  total?: number;
  /** Marks the subject was out of. */
  outOf?: number;
  percentage?: number;
  grade?: string;
  result: 'pass' | 'fail' | 'na';
  remark?: string;
}

export interface ExamResult {
  examId: string;
  examName: string;
  examNameHi: string;
  examType: string;
  /** Calendar year the academic year started in, e.g. 2026 for 2026-27. */
  year: number;
  subjects: ExamSubjectResult[];
  overallPercentage?: number;
  /** The same kind of exam a year earlier. */
  lastYearPercentage?: number;
}

export interface AcademicsBundle {
  child: ChildRef;
  currentYear: number;
  exams: ExamResult[];
  /** A published term report card exists to view and print. */
  hasReportCard: boolean;
}

// ── Attendance ───────────────────────────────────────────────────────────────

export interface AttendanceRecordView {
  date: string;
  status: AttendanceStatus;
  note?: string;
}

export interface AttendanceBundle {
  child: ChildRef;
  month: string; // "YYYY-MM"
  records: AttendanceRecordView[];
  monthSummary: { total: number; present: number; absent: number; late: number; attendanceRate: number };
  yearSummary: { total: number; present: number; absent: number; late: number; attendanceRate: number };
}

// ── Fees ─────────────────────────────────────────────────────────────────────

export interface UnpaidFeeView {
  _id: string;
  childId: string;
  label: Both;
  balance: number;
  dueDate: string;
  /** Asked for now (this month or earlier); later months can be paid ahead. */
  dueNow: boolean;
  overdue: boolean;
}

export interface FeePaymentView {
  _id: string;
  childId: string;
  label: Both;
  amount: number;
  date: string;
  mode: PaymentMode;
  receiptNumber?: string;
}

export interface FeesBundle {
  unpaid: UnpaidFeeView[];
  payments: FeePaymentView[];
  /** The school has an online payment gateway switched on. */
  onlinePayment: boolean;
}

// ── Term Report Card ─────────────────────────────────────────────────────────

/** Just the student fields the report-card document needs to render — not
 *  the full student record (no fee/medical/contact info a parent doesn't
 *  need for this view). */
export interface ReportCardStudentView {
  _id: string;
  fullName: string;
  admissionNumber: string;
  rollNumber?: string;
  class: string;
  section: string;
  fatherName?: string;
  motherName?: string;
  dateOfBirth?: string;
  photoUrl?: string;
}

export interface ReportCardBundle {
  available: boolean;
  reportCard?: ITermReportCard;
  template?: IReportCardTemplate;
  student?: ReportCardStudentView;
  schoolSettings?: ISchoolSettings;
  qrDataUri?: string;
}

export const parentWorkspaceService = {
  /** Which students this parent account may see. Re-read from the User
   *  document (not the JWT) so an admin re-linking a parent's children takes
   *  effect on the parent's next request, not just their next login. */
  async getLinkedStudentIds(ctx: AuthContext): Promise<string[]> {
    const user = await User.findOne({ _id: ctx.userId, schoolId: ctx.schoolId }).lean();
    return user?.linkedStudentIds ?? [];
  },

  /** Every child-scoped endpoint must go through this — a parent may only ever
   *  read data for a student on their own linkedStudentIds list. */
  async getOwnedStudent(ctx: AuthContext, childId: string): Promise<IStudent> {
    const linkedStudentIds = await this.getLinkedStudentIds(ctx);
    if (!linkedStudentIds.includes(childId)) {
      throw new ForbiddenError('You do not have access to this student');
    }
    const student = await studentRepository.findById(childId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    return student;
  },

  /** The parent's active children, in the order they were linked. */
  async getChildren(ctx: AuthContext): Promise<IStudent[]> {
    const ids = await this.getLinkedStudentIds(ctx);
    const students = await Promise.all(ids.map((id) => studentRepository.findById(id, ctx.schoolId)));
    return students.filter((s): s is IStudent => !!s && s.admissionStatus !== 'inactive');
  },

  async getWorkspace(ctx: AuthContext, activeChildId?: string): Promise<ParentWorkspaceBundle> {
    const [students, settings] = await Promise.all([
      this.getChildren(ctx),
      schoolSettingsService.getSettings(ctx.schoolId),
    ]);
    const school = { name: settings.schoolName, logoUrl: settings.logoUrl };
    if (students.length === 0) {
      const nameOf = await translationService.hindiNames([ctx.displayName]);
      return {
        parent: { _id: ctx.userId, name: ctx.displayName, nameHi: nameOf(ctx.displayName) },
        school, children: [], schedule: [], subjects: [], notifications: [], nextEvent: null,
        fees: { total: 0, childIds: [], overdue: false },
      };
    }

    const today = attendanceRepository.todayString();
    const yearStart = academicYearStart(today);
    const activeStudent = students.find((s) => String(s._id) === activeChildId) ?? students[0];
    const activeId = String(activeStudent._id);

    const perChild = await Promise.all(students.map(async (student) => {
      const studentId = String(student._id);
      const [summary, marked, fees, homework, done] = await Promise.all([
        attendanceRepository.getSummary(ctx.schoolId, { studentId, dateFrom: yearStart, dateTo: today }),
        attendanceRepository.findByStudentAndDate(ctx.schoolId, studentId, today),
        feeRepository.findByStudent(ctx.schoolId, studentId),
        schoolPostService.listForClass(ctx.schoolId, student.class, student.section, 'homework'),
        HomeworkDone.find({ schoolId: ctx.schoolId, studentId }).select('postId').lean<{ postId: string }[]>(),
      ]);
      return { student, studentId, summary, marked, fees, homework, done: new Set(done.map((d) => d.postId)) };
    }));
    const active = perChild.find((c) => c.studentId === activeId)!;

    const [timetable, periodSlots, marks, news, activities, events] = await Promise.all([
      timetableRepository.findByClassSectionAnyYear(ctx.schoolId, activeStudent.class, activeStudent.section),
      periodSlotRepository.findAll(ctx.schoolId),
      marksRepository.findAll(ctx.schoolId, { studentId: activeId, workflowStatus: 'published', limit: 200 }),
      schoolPostService.listForClass(ctx.schoolId, activeStudent.class, activeStudent.section, 'news', 3),
      schoolPostService.listForClass(ctx.schoolId, activeStudent.class, activeStudent.section, 'activity', 3),
      findParentEvents(ctx.schoolId, 4, 30),
    ]);

    // New homework, news and activities from the last week, newest first.
    const weekAgo = Date.now() - 7 * 86_400_000;
    const recentPosts = [...active.homework.slice(0, 3), ...news, ...activities]
      .filter((p) => new Date(p.createdAt).getTime() >= weekAgo)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 6);

    const { dayOfWeek, hhmm } = istClock();
    const slotById = new Map(periodSlots.map((s) => [String(s._id), s]));
    const periods = (timetable?.entries ?? [])
      .filter((e) => e.dayOfWeek === dayOfWeek)
      .flatMap((entry) => {
        const slot = slotById.get(entry.slotId);
        return slot ? [{ entry, slot }] : [];
      })
      .sort((a, b) => a.slot.startTime.localeCompare(b.slot.startTime));

    const [nameOf, labelOf] = await Promise.all([
      translationService.hindiNames([
        ctx.displayName, ...students.map((s) => s.fullName), ...periods.map((p) => p.entry.teacherName ?? ''),
      ]),
      translationService.hindiLabels([
        ...periods.map((p) => p.entry.subjectName),
        ...marks.records.map((m) => m.subjectName),
        ...recentPosts.map((p) => p.subject ?? ''),
      ]),
      schoolPostService.ensureTranslated(recentPosts),
      translateEvents(events),
    ]);

    const children: ChildSummary[] = perChild.map(({ student, studentId, summary, marked, homework, done }) => ({
      _id: studentId,
      name: student.fullName,
      nameHi: nameOf(student.fullName),
      grade: student.class,
      section: student.section,
      rollNumber: student.rollNumber,
      gender: student.gender,
      photoUrl: student.photoUrl,
      status: !marked ? 'not_marked'
        : marked.status === 'leave_approved' ? 'leave'
        : marked.status === 'half_day' ? 'present'
        : marked.status,
      markedAt: marked?.markedAt
        ? new Date(marked.markedAt).toLocaleTimeString('en-US', { timeZone: IST, hour: 'numeric', minute: '2-digit' })
        : undefined,
      attendancePercent: summary.attendanceRate,
      homeworkLeft: homework.filter((p) => isOpenHomework(p, today) && !done.has(String(p._id))).length,
    }));

    const schedule: ScheduleEntry[] = periods.map(({ entry, slot }) => ({
      _id: entry._id ? String(entry._id) : `${String(slot._id)}-${entry.subjectName}`,
      startTime: slot.startTime,
      endTime: slot.endTime,
      subject: entry.subjectName,
      subjectHi: labelOf(entry.subjectName),
      room: entry.roomNumber || undefined,
      teacher: entry.teacherName,
      teacherHi: entry.teacherName ? nameOf(entry.teacherName) : undefined,
      isCurrent: hhmm >= slot.startTime && hhmm < slot.endTime,
      isDone: hhmm >= slot.endTime,
    }));

    const subjects = subjectSnapshots(marks.records, labelOf);
    const fees = feesDue(perChild.flatMap((c) => c.fees), today);

    const twoDaysAgo = Date.now() - 2 * 86_400_000;
    const notifications: NotificationItem[] = recentPosts.map((p) => ({
      _id: `post-${String(p._id)}`,
      kind: 'post',
      postKind: p.kind,
      title: p.title,
      translation: p.translation,
      subject: p.subject,
      subjectHi: p.subject ? labelOf(p.subject) : undefined,
      date: istDate(new Date(p.createdAt)),
      read: new Date(p.createdAt).getTime() < twoDaysAgo,
    }));
    if (fees.overdue) notifications.push({ _id: 'fee', kind: 'fee', amount: fees.total, read: false });
    if (active.summary.total >= 10 && active.summary.attendanceRate < 85) {
      notifications.push({ _id: 'attendance', kind: 'attendance', percent: active.summary.attendanceRate, read: true });
    }
    notifications.push(...events.map((e): NotificationItem => ({
      _id: `event-${String(e._id)}`, kind: 'event', event: toFeedEvent(e), read: true,
    })));
    const falling = subjects.filter((s) => s.trend === 'down').sort((a, b) => a.percent - b.percent)[0];
    if (falling) {
      notifications.push({
        _id: 'marks', kind: 'marks', subject: falling.subject, subjectHi: falling.subjectHi, percent: falling.percent, read: true,
      });
    }

    return {
      parent: { _id: ctx.userId, name: ctx.displayName, nameHi: nameOf(ctx.displayName) },
      school,
      children,
      fees,
      nextEvent: events[0] ? toFeedEvent(events[0]) : null,
      schedule,
      subjects,
      notifications,
    };
  },

  /** Rule-based answers over the same data the screens show, in the parent's language.
   *  Not an AI model. */
  async askAI(ctx: AuthContext, childId: string, question: string, lang: TextLanguage): Promise<string> {
    await this.getOwnedStudent(ctx, childId);
    const bundle = await this.getWorkspace(ctx, childId);
    const child = bundle.children.find((c) => c._id === childId);
    if (!child) throw new NotFoundError('Child');

    const hi = lang === 'hi';
    const say = (hindi: string, english: string) => (hi ? hindi : english);
    const name = firstNameOf(hi ? child.nameHi : child.name);
    const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
    const day = (iso: string) => new Date(iso).toLocaleDateString(hi ? 'hi-IN-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const subject = (s: SubjectSnapshot) => (hi ? s.subjectHi : s.subject);
    const q = question.toLowerCase();
    const asks = (...words: string[]) => words.some((w) => q.includes(w));

    if (asks('fee', 'due', 'paid', 'receipt', 'payment', 'फ़ीस', 'फीस', 'रसीद', 'बकाया', 'भुगतान')) {
      const { total, dueDate } = bundle.fees;
      return total > 0
        ? say(`कुल ${rupees(total)} बकाया है। सबसे पहले की तारीख ${day(dueDate!)} है।`, `${rupees(total)} is due in all. The earliest due date is ${day(dueDate!)}.`)
        : say('अभी कोई फ़ीस बकाया नहीं है।', 'No fees are due right now.');
    }
    if (asks('homework', 'होमवर्क', 'गृहकार्य')) {
      return child.homeworkLeft > 0
        ? say(`${name} का ${child.homeworkLeft} होमवर्क बाकी है।`, `${name} has ${child.homeworkLeft} homework left to do.`)
        : say(`${name} का कोई होमवर्क बाकी नहीं है।`, `${name} has no homework left.`);
    }
    if (asks('attend', 'present', 'absent', 'हाज़िरी', 'हाजिरी', 'उपस्थित')) {
      return say(`इस साल ${name} की हाज़िरी ${child.attendancePercent}% है।`, `${name}'s attendance this year is ${child.attendancePercent}%.`);
    }
    if (asks('ptm', 'meeting', 'बैठक')) {
      const meeting = (await findParentEvents(ctx.schoolId, 50, 120)).find((e) => e.eventType === 'ptm');
      return meeting
        ? say(`अगली अभिभावक बैठक ${day(meeting.startDate.toISOString())} को है।`, `The next parent-teacher meeting is on ${day(meeting.startDate.toISOString())}.`)
        : say('अभी कोई बैठक तय नहीं है।', 'No meeting is planned right now.');
    }
    if (asks('event', 'upcoming', 'holiday', 'छुट्टी', 'कार्यक्रम')) {
      const e = bundle.nextEvent;
      if (!e) return say('अभी कोई कार्यक्रम तय नहीं है।', 'Nothing is scheduled right now.');
      const title = e.translation?.language === lang ? e.translation.title : e.title;
      return `${title}, ${day(e.startDate)}`;
    }
    if (asks('personalit', 'behavio', 'habit', 'conduct', 'स्वभाव', 'आदत')) {
      return say(`${name} के बारे में शिक्षक ने जो देखा, वह "स्वभाव" में पढ़ें।`, `Open "Personality" to read what the teacher has noticed about ${name}.`);
    }
    if (bundle.subjects.length === 0) {
      return say(`${name} के नंबर अभी नहीं आए हैं।`, `${name}'s marks are not out yet.`);
    }
    const ranked = [...bundle.subjects].sort((a, b) => b.percent - a.percent);
    const best = ranked[0];
    const weakest = ranked[ranked.length - 1];
    return ranked.length === 1
      ? say(`${name} के ${subject(best)} में ${best.percent}% हैं।`, `${name} has ${best.percent}% in ${subject(best)}.`)
      : say(
          `${name} सबसे अच्छा ${subject(best)} में है (${best.percent}%)। सबसे ज़्यादा मदद ${subject(weakest)} में चाहिए (${weakest.percent}%)।`,
          `${name} is strongest in ${subject(best)} (${best.percent}%) and needs the most help in ${subject(weakest)} (${weakest.percent}%).`,
        );
  },

  /** Exam-wise marks, newest exam first. Published results only. */
  async getAcademics(ctx: AuthContext, childId: string): Promise<AcademicsBundle> {
    return this.academicsOf(ctx, await this.getOwnedStudent(ctx, childId));
  },

  /** The same results for a student the caller has already been allowed to see. Does no access
   *  check of its own; also used by the staff assistant to show the parent-style report card. */
  async academicsOf(ctx: AuthContext, student: IStudent): Promise<AcademicsBundle> {
    const childId = student._id.toString();
    const [{ records }, card] = await Promise.all([
      marksRepository.findAll(ctx.schoolId, { studentId: childId, workflowStatus: 'published', limit: 500 }),
      termReportCardRepository.findLatestPublishedByStudent(ctx.schoolId, childId),
    ]);

    const examIds = [...new Set(records.map((m) => m.examId))];
    const exams = (await Promise.all(examIds.map((id) => examRepository.findById(id, ctx.schoolId))))
      .filter((e): e is NonNullable<typeof e> => !!e);
    const [nameOf, labelOf] = await Promise.all([
      translationService.hindiNames([student.fullName]),
      translationService.hindiLabels([...exams.map((e) => e.name), ...records.map((m) => m.subjectName)]),
    ]);

    // Exams carry no academic year of their own, so it comes from their date.
    const heldOn = (e: (typeof exams)[number]) => istDate(new Date(e.startDate ?? e.createdAt));
    const results = exams
      .sort((a, b) => heldOn(b).localeCompare(heldOn(a)))
      .map((exam): ExamResult => {
        const subjects = records
          .filter((m) => m.examId === String(exam._id))
          .map((m): ExamSubjectResult => ({
            subject: m.subjectName,
            subjectHi: labelOf(m.subjectName),
            total: m.total,
            outOf: m.total && m.percentage ? Math.round((m.total / m.percentage) * 100) : undefined,
            percentage: m.percentage,
            grade: m.grade,
            result: m.result,
            remark: m.remark,
          }));
        const percents = subjects.flatMap((s) => (typeof s.percentage === 'number' ? [s.percentage] : []));
        return {
          examId: String(exam._id),
          examName: exam.name,
          examNameHi: labelOf(exam.name),
          examType: exam.examType,
          year: Number(academicYearStart(heldOn(exam)).slice(0, 4)),
          subjects,
          overallPercentage: percents.length ? Math.round(percents.reduce((a, b) => a + b, 0) / percents.length) : undefined,
        };
      });
    for (const r of results) {
      r.lastYearPercentage = results.find((x) => x.year === r.year - 1 && x.examType === r.examType)?.overallPercentage;
    }

    return {
      child: { _id: childId, name: student.fullName, nameHi: nameOf(student.fullName), grade: student.class, section: student.section },
      currentYear: Number(academicYearStart(attendanceRepository.todayString()).slice(0, 4)),
      exams: results,
      hasReportCard: !!card,
    };
  },

  /** Who to call: the class teacher, or the school office. */
  async getContacts(ctx: AuthContext, childId: string): Promise<ContactsBundle> {
    const student = await this.getOwnedStudent(ctx, childId);
    const [assignment, settings] = await Promise.all([
      classTeacherRepository.findOne(ctx.schoolId, student.class, student.section),
      schoolSettingsService.getSettings(ctx.schoolId),
    ]);
    const teacher = assignment ? await teacherRepository.findById(assignment.teacherId, ctx.schoolId) : null;
    const name = teacher?.fullName ?? assignment?.teacherName;
    const nameOf = await translationService.hindiNames(name ? [name] : []);
    return {
      classTeacher: name ? { name, nameHi: nameOf(name), phone: teacher?.phone || undefined } : null,
      school: {
        name: settings.schoolName,
        phone: settings.reportCardBranding?.phone || undefined,
        opens: settings.attendanceRules.startTime,
        closes: settings.attendanceRules.schoolEndTime,
      },
    };
  },

  async setHomeworkDone(ctx: AuthContext, childId: string, postId: string, done: boolean): Promise<void> {
    const student = await this.getOwnedStudent(ctx, childId);
    const homework = await schoolPostService.listForClass(ctx.schoolId, student.class, student.section, 'homework');
    if (!homework.some((p) => String(p._id) === postId)) throw new NotFoundError('Homework');
    const key = { schoolId: ctx.schoolId, studentId: childId, postId };
    if (done) await HomeworkDone.updateOne(key, { $setOnInsert: { doneBy: ctx.userId } }, { upsert: true });
    else await HomeworkDone.deleteOne(key);
  },

  /** One calendar month of attendance plus the running year summary, for the
   *  Attendance screen's month-by-month view. */
  async getAttendance(ctx: AuthContext, childId: string, month?: string): Promise<AttendanceBundle> {
    const student = await this.getOwnedStudent(ctx, childId);

    const targetMonth = month && /^\d{4}-\d{2}$/.test(month) ? month : attendanceRepository.todayString().slice(0, 7);
    const [y, m] = targetMonth.split('-').map(Number);
    const monthStart = `${targetMonth}-01`;
    const lastDay = new Date(y, m, 0).getDate();
    const monthEnd = `${targetMonth}-${String(lastDay).padStart(2, '0')}`;
    const yearStart = academicYearStart(monthStart);
    const yearEnd = `${Number(yearStart.slice(0, 4)) + 1}-03-31`;

    const [monthResult, monthSummary, yearSummary, nameOf] = await Promise.all([
      attendanceRepository.findByStudent(ctx.schoolId, childId, { page: 1, limit: 31, dateFrom: monthStart, dateTo: monthEnd }),
      attendanceRepository.getSummary(ctx.schoolId, { studentId: childId, dateFrom: monthStart, dateTo: monthEnd }),
      attendanceRepository.getSummary(ctx.schoolId, { studentId: childId, dateFrom: yearStart, dateTo: yearEnd }),
      translationService.hindiNames([student.fullName]),
    ]);

    const records: AttendanceRecordView[] = monthResult.records
      .map((r) => ({ date: r.date, status: r.status, note: r.note }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));

    return {
      child: { _id: childId, name: student.fullName, nameHi: nameOf(student.fullName), grade: student.class, section: student.section },
      month: targetMonth,
      records,
      monthSummary,
      yearSummary,
    };
  },

  async getPersonality(ctx: AuthContext, childId: string) {
    await this.getOwnedStudent(ctx, childId);
    const bundle = await personalityEvaluationService.getForParent(childId, ctx.schoolId);
    const profile = bundle.profile;
    if (!profile) return bundle;
    const note = profile.parentSummary;
    const nameOf = await translationService.hindiNames([profile.evaluatedByName, note?.checkedByName ?? '']);
    return {
      childId,
      profile: {
        ...profile,
        evaluatedByNameHi: nameOf(profile.evaluatedByName),
        parentSummary: note && { ...note, checkedByNameHi: nameOf(note.checkedByName ?? '') },
      },
    };
  },

  /** What the family owes and has paid, over all children. */
  async getFees(ctx: AuthContext): Promise<FeesBundle> {
    await parentPaymentService.recoverUnfinished(ctx);
    const childIds = (await this.getChildren(ctx)).map((s) => String(s._id));
    const today = attendanceRepository.todayString();
    const [records, payments, onlinePayment] = await Promise.all([
      Promise.all(childIds.map((id) => feeRepository.findByStudent(ctx.schoolId, id))).then((x) => x.flat()),
      Promise.all(childIds.map((id) => feePaymentRepository.findByStudent(id, ctx.schoolId))).then((x) => x.flat()),
      parentPaymentService.isAvailable(ctx.schoolId),
    ]);
    const recordById = new Map(records.map((r) => [String(r._id), r]));
    const labelOf = await translationService.hindiLabels(records.map((r) => r.customHead ?? ''));
    const endOfMonth = monthEnd(today);

    return {
      unpaid: records.filter(isUnpaid)
        .map((f) => {
          const dueDate = dayOf(f.dueDate);
          return {
            _id: String(f._id),
            childId: f.studentId,
            label: feeLabel(f, labelOf),
            balance: f.balance,
            dueDate,
            dueNow: dueDate <= endOfMonth,
            overdue: dueDate < today,
          };
        })
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      payments: payments
        .sort((a, b) => new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime())
        .map((p) => {
          const record = recordById.get(p.feeRecordId);
          return {
            _id: String(p._id),
            childId: p.studentId,
            label: record ? feeLabel(record, labelOf) : { hi: 'फ़ीस', en: 'Fee' },
            amount: p.amount,
            date: istDate(new Date(p.paymentDate)),
            mode: p.paymentMode,
            receiptNumber: p.receiptNumber,
          };
        }),
      onlinePayment,
    };
  },

  async createPaymentOrder(ctx: AuthContext, rawInput: unknown) {
    const childIds = (await this.getChildren(ctx)).map((s) => String(s._id));
    return parentPaymentService.createOrder(rawInput, childIds, ctx);
  },

  async getReceiptPdf(ctx: AuthContext, paymentId: string): Promise<{ buffer: Buffer; filename: string }> {
    const payment = await feePaymentRepository.findById(paymentId, ctx.schoolId);
    const childIds = await this.getLinkedStudentIds(ctx);
    if (!payment || !childIds.includes(payment.studentId)) throw new NotFoundError('Receipt');
    return feeService.getReceiptPdf(paymentId, ctx);
  },

  /** Homework, school news, activities and the calendar for the child's class. */
  async getFeed(ctx: AuthContext, childId: string): Promise<SchoolFeedBundle> {
    const student = await this.getOwnedStudent(ctx, childId);
    const [homework, news, activities, events, done] = await Promise.all([
      schoolPostService.listForClass(ctx.schoolId, student.class, student.section, 'homework'),
      schoolPostService.listForClass(ctx.schoolId, student.class, student.section, 'news'),
      schoolPostService.listForClass(ctx.schoolId, student.class, student.section, 'activity'),
      findParentEvents(ctx.schoolId, 10, 60),
      HomeworkDone.find({ schoolId: ctx.schoolId, studentId: childId }).select('postId').lean<{ postId: string }[]>(),
    ]);
    const posts = [...homework, ...news, ...activities]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const [nameOf, labelOf] = await Promise.all([
      translationService.hindiNames([student.fullName, ...posts.map((p) => p.createdByName)]),
      translationService.hindiLabels(homework.map((p) => p.subject ?? '')),
      schoolPostService.ensureTranslated(posts),
      translateEvents(events),
    ]);
    const view = (p: ISchoolPost): ParentPostView => ({
      ...toPostView(p, ctx),
      canDelete: false,
      subjectHi: p.subject ? labelOf(p.subject) : undefined,
      createdByNameHi: nameOf(p.createdByName),
    });
    const today = attendanceRepository.todayString();
    const ticked = new Set(done.map((d) => d.postId));

    return {
      child: { _id: childId, name: student.fullName, nameHi: nameOf(student.fullName), grade: student.class, section: student.section },
      homework: homework.map((p) => ({ ...view(p), open: isOpenHomework(p, today), done: ticked.has(String(p._id)) })),
      news: news.map(view),
      activities: activities.map(view).sort((a, b) => (b.activityDate ?? '').localeCompare(a.activityDate ?? '')),
      events: events.map(toFeedEvent),
    };
  },

  /** The most recent *published* term report card for the child, plus everything the
   *  TermReportCardDocument component needs to render it. Draft cards are never returned:
   *  publishing is what makes a card parent-visible. */
  async getReportCard(ctx: AuthContext, childId: string): Promise<ReportCardBundle> {
    const student = await this.getOwnedStudent(ctx, childId);

    const cardDoc = await termReportCardRepository.findLatestPublishedByStudent(ctx.schoolId, childId);
    if (!cardDoc) return { available: false };

    const reportCard = cardDoc.toObject() as ITermReportCard;

    const [template, schoolSettings] = await Promise.all([
      reportCardTemplateRepository.findByClassYear(ctx.schoolId, cardDoc.class, cardDoc.academicYear),
      schoolSettingsService.getSettings(ctx.schoolId),
    ]);

    const verifyUrl = `${env.FRONTEND_URL}/verify/term-report-card/${cardDoc.verificationToken}`;
    const qrDataUri = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 240 });

    return {
      available: true,
      reportCard,
      template: template ?? undefined,
      student: {
        _id: student._id.toString(),
        fullName: student.fullName,
        admissionNumber: student.admissionNumber,
        rollNumber: student.rollNumber,
        class: student.class,
        section: student.section,
        fatherName: student.fatherName,
        motherName: student.motherName,
        dateOfBirth: student.dateOfBirth ? new Date(student.dateOfBirth).toISOString() : undefined,
        photoUrl: student.photoUrl,
      },
      schoolSettings,
      qrDataUri,
    };
  },
};
