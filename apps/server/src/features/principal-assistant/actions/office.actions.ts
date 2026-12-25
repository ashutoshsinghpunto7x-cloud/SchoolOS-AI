import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, cardNotes } from '../action-registry';
import { choose, Choice } from '../action-choice';
import { dateField, optionalDate, optionalTime, pickField, wordField } from '../action-fields';
import { allTeacherIds, missedNote, sendToEach, teachersReached } from '../action-notify';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { classNameVariants } from '../../../lib/class-name';
import { ValidationError } from '../../../middlewares/errorHandler';
import { LeaveRequest } from '../../leave-requests/leave-request.model';
import { leaveRequestService } from '../../leave-requests/leave-request.service';
import { eventService } from '../../events/event.service';
import { Teacher } from '../../teachers/teacher.model';
import { Student } from '../../students/student.model';
import { Attendance } from '../../attendance/attendance.model';
import { User } from '../../users/user.model';
import { staffAttendanceService } from '../../staff-attendance/staff-attendance.service';
import { staffAttendanceRepository } from '../../staff-attendance/staff-attendance.repository';
import type { StaffAttendanceStatus } from '../../staff-attendance/staff-attendance.model';
import { notificationService } from '../../notifications/notification.service';
import { attendanceRepository } from '../../attendance/attendance.repository';
import { communicationService } from '../../communications/communication.service';

// ── Principal-assistant actions beyond meetings ──────────────────────────────
// Same contract as meeting.action.ts: buildPreview never mutates, execute calls
// the real feature service, and the Principal confirms before anything happens.

const todayISO = () => attendanceRepository.todayString();
const tomorrowISO = () => {
  const d = new Date(`${todayISO()}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

// ── 1. Approve / reject a leave request ──────────────────────────────────────

const leaveSchema = z.object({
  teacherName: z.string().trim().max(120).default(''),
  decision: wordField(['', 'approve', 'reject'], ''),
  reviewNote: z.string().trim().max(500).default(''),
  pick: pickField,
});
type LeaveParams = z.infer<typeof leaveSchema>;

interface PendingLeave { _id: unknown; teacherName: string; dateFrom: string; dateTo: string; leaveType: string; reason: string }
const leaveDates = (l: PendingLeave) =>
  `${l.dateFrom}${l.dateTo !== l.dateFrom ? ` to ${l.dateTo}` : ''} (${l.leaveType === 'half_day' ? 'half day' : 'full day'})`;

async function findPendingLeave(ctx: AuthContext, p: LeaveParams): Promise<Choice<PendingLeave>> {
  const pending = await LeaveRequest.find({ schoolId: ctx.schoolId, status: 'pending' }).sort({ dateFrom: 1, createdAt: 1 }).limit(300).lean<PendingLeave[]>();
  return choose(pending, {
    typed: p.teacherName, pick: p.pick, id: (l) => String(l._id), name: (l) => l.teacherName, label: (l) => `${l.teacherName}, ${leaveDates(l)}`, offerAll: true,
    ask: "Tell me which teacher's leave this is for.", none: `No pending leave request found for "${p.teacherName}".`,
  });
}
const leaveStops = (c: Choice<PendingLeave>, p: LeaveParams) => [c.problem, !p.decision && 'Choose whether to approve or reject it.'];

export const reviewLeaveAction: ActionDefinition<LeaveParams, Choice<PendingLeave>, { summary: string }> = {
  id: 'REVIEW_LEAVE_REQUEST',
  description: 'Approve or reject a teacher\'s pending leave request — "approve Mrs Sharma\'s leave", "reject Rahul\'s leave, we have exams", "sharma madam ko chhutti de do", "rahul ki leave manzoor karo", "rahul ki leave mat do".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: leaveSchema,
  paramsShapeDescription: `
Fields:
- teacherName (string): the teacher whose leave request is being decided, name only (no "sir"/"madam"/"Mrs").
- decision ("approve" | "reject"): what the Principal wants; null if they said neither.
- reviewNote (string): the reason given for a rejection, else empty.`.trim(),
  buildPreview: findPendingLeave,
  describePreview(choice, params): ActionPreview {
    const { one, field } = choice;
    return {
      title: params.decision === 'approve' ? 'Approve leave' : params.decision === 'reject' ? 'Reject leave' : 'Decide on leave',
      target: one ? String(one._id) : undefined,
      fields: [
        ...(field ? [field] : []),
        { key: 'teacherName', label: field ? 'You asked for' : 'Teacher', value: one?.teacherName ?? params.teacherName, type: 'text', editable: true },
        { key: 'decision', label: 'Decision', value: params.decision, type: 'choice', editable: true,
          options: [{ value: 'approve', label: 'Approve' }, { value: 'reject', label: 'Reject' }] },
        ...(one ? [{ key: 'dates', label: 'Dates', value: leaveDates(one), type: 'text' as const, editable: false },
          { key: 'reason', label: 'Reason given', value: one.reason, type: 'text' as const, editable: false }] : []),
        ...(params.decision === 'reject' ? [{ key: 'reviewNote', label: 'Note to teacher', value: params.reviewNote, type: 'textarea' as const, editable: true }] : []),
      ],
      ...cardNotes(leaveStops(choice, params)),
    };
  },
  async execute(ctx, params) {
    const choice = await findPendingLeave(ctx, params);
    const problem = leaveStops(choice, params).find(Boolean);
    if (problem || !choice.one) throw new ValidationError(problem || 'No pending leave request found for that teacher.');
    const { one } = choice;
    const id = String(one._id);
    let cover = '';
    if (params.decision === 'approve') {
      const r = await leaveRequestService.approve(id, ctx) as { coverNeeded?: { classes: string[] } };
      if (r.coverNeeded) cover = ` They are the class teacher of ${r.coverNeeded.classes.join(', ')}: assign the first-period substitute or appoint someone to mark attendance.`;
    } else await leaveRequestService.reject(id, { reviewNote: params.reviewNote || undefined }, ctx);
    return { summary: `${one.teacherName}'s leave (${one.dateFrom}) ${params.decision === 'approve' ? 'approved' : 'rejected'}.${cover}` };
  },
  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};

// ── 2. Create an event / holiday / PTM ───────────────────────────────────────

const eventSchema = z.object({
  title: z.string().trim().min(1).max(200).default('School Event'),
  eventType: wordField(['holiday', 'ptm', 'examination', 'school_event', 'general'], 'school_event'),
  date: dateField(tomorrowISO),
  endDate: optionalDate,
  startTime: optionalTime,
  location: z.string().trim().max(300).default(''),
  notes: z.string().trim().max(1000).default(''),
});
type EventParams = z.infer<typeof eventSchema>;

const endBeforeStart = (p: EventParams) => !!p.endDate && p.endDate < p.date && 'The end date is before the start date.';

export const createEventAction: ActionDefinition<EventParams, Record<string, never>, { title: string; date: string }> = {
  id: 'CREATE_EVENT',
  description: 'Create a school event, holiday, PTM or exam date on the calendar — "add a holiday on Friday", "create a PTM on 5 December". (Staff meetings → SCHEDULE_STAFF_MEETING.)',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: eventSchema,
  paramsShapeDescription: `
Fields:
- title (string): short event name, e.g. "Diwali Holiday". Always give one when the type is clear (a PTM is "Parent Teacher Meeting").
- eventType ("holiday" | "ptm" | "examination" | "school_event" | "general"): best fit.
- date (string, YYYY-MM-DD): the (first) day. Resolve relative dates against today.
- endDate (string, YYYY-MM-DD, optional): last day only for multi-day events.
- startTime (string, HH:MM 24-hour, optional), location (string), notes (string).`.trim(),
  async buildPreview() { return {}; },
  describePreview(_p, params): ActionPreview {
    return {
      title: 'Create event',
      fields: [
        { key: 'title', label: 'Title', value: params.title, type: 'text', editable: true },
        { key: 'eventType', label: 'Type', value: params.eventType, type: 'choice', editable: true, options: [
          { value: 'holiday', label: 'Holiday' }, { value: 'ptm', label: 'PTM' }, { value: 'examination', label: 'Exam' },
          { value: 'school_event', label: 'School event' }, { value: 'general', label: 'General' }] },
        { key: 'date', label: 'Date', value: params.date, type: 'date', editable: true },
        { key: 'endDate', label: 'End date', value: params.endDate ?? params.date, type: 'date', editable: true },
        { key: 'startTime', label: 'Time', value: params.startTime ?? '', type: 'time', editable: true },
        { key: 'location', label: 'Venue', value: params.location, type: 'text', editable: true },
        { key: 'notes', label: 'Notes', value: params.notes, type: 'textarea', editable: true },
      ],
      ...cardNotes([endBeforeStart(params)], [
        (params.endDate ?? params.date) < todayISO() && `${params.date} has already passed.`,
        params.eventType === 'holiday' && 'A holiday closes the school in the app: no attendance is expected on that day.',
      ]),
    };
  },
  async execute(ctx, params) {
    const problem = endBeforeStart(params);
    if (problem) throw new ValidationError(problem);
    const event = await eventService.createEvent({
      title: params.title, eventType: params.eventType, status: 'published',
      startDate: params.date, endDate: params.endDate ?? params.date,
      startTime: params.startTime || undefined, isAllDay: !params.startTime,
      location: params.location || undefined, notes: params.notes || undefined,
      audience: ['all'],
    }, ctx);
    return { title: event.title, date: params.date };
  },
  describeResult: (r): ActionResultSummary => ({ summary: `"${r.title}" added to the calendar for ${r.date}.` }),
};

// ── 3. Mark a teacher absent ─────────────────────────────────────────────────

const markAbsentSchema = z.object({ teacherName: z.string().trim().max(120).default(''), pick: pickField });
type MarkAbsentParams = z.infer<typeof markAbsentSchema>;
interface TeacherHit { fullName: string; employeeId: string }

async function findTeacher(ctx: AuthContext, p: MarkAbsentParams): Promise<Choice<TeacherHit>> {
  const teachers = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false }).sort({ fullName: 1 }).limit(500).select('fullName employeeId').lean<TeacherHit[]>();
  return choose(teachers, {
    typed: p.teacherName, pick: p.pick, id: (t) => t.employeeId, name: (t) => t.fullName, label: (t) => `${t.fullName} (${t.employeeId})`,
    ask: 'Tell me which teacher.', none: `No teacher called "${p.teacherName}" was found.`,
  });
}

const STAFF_STATUS_LABEL: Record<StaffAttendanceStatus, string> = {
  present: 'present', late: 'late', half_day: 'half day', absent: 'absent',
};

interface MarkAbsentPreviewData {
  choice: Choice<TeacherHit>;
  /** Today's staff attendance for the one matched teacher, if already marked. */
  existing?: { status: StaffAttendanceStatus; checkInTime?: Date } | null;
}

export const markTeacherAbsentAction: ActionDefinition<MarkAbsentParams, MarkAbsentPreviewData, { name: string }> = {
  id: 'MARK_TEACHER_ABSENT',
  description: 'Mark a teacher ABSENT for today in staff attendance — "mark Rahul sir absent today", "Mrs Gupta aaj nahi aayi, absent mark karo". (Granting / refusing LEAVE → REVIEW_LEAVE_REQUEST.)',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: markAbsentSchema,
  paramsShapeDescription: `Fields:\n- teacherName (string): the teacher's name only, no titles.`,
  async buildPreview(ctx, params) {
    const choice = await findTeacher(ctx, params);
    if (!choice.one) return { choice };
    const record = await staffAttendanceRepository.findForEmployeeOnDate(ctx.schoolId, choice.one.employeeId, staffAttendanceRepository.todayString());
    return { choice, existing: record ? { status: record.status, checkInTime: record.checkIn?.time } : null };
  },
  describePreview({ choice, existing }, params): ActionPreview {
    const { one, field } = choice;
    let note = '';
    if (one && existing) {
      if (existing.status === 'absent') note = `${one.fullName} is already marked absent today.`;
      else {
        const at = existing.checkInTime
          ? ` (checked in at ${existing.checkInTime.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true })})`
          : '';
        note = `${one.fullName} is already marked ${STAFF_STATUS_LABEL[existing.status]} today${at}. Pressing Confirm changes it to absent.`;
      }
    }
    return {
      title: 'Mark teacher absent',
      target: one?.employeeId,
      fields: [
        ...(field ? [field] : []),
        { key: 'teacherName', label: field ? 'You asked for' : 'Teacher', value: one?.fullName ?? params.teacherName, type: 'text', editable: true },
        { key: 'date', label: 'Date', value: todayISO(), type: 'text', editable: false },
      ],
      ...cardNotes([choice.problem], [note]),
    };
  },
  async execute(ctx, params) {
    const { one, problem } = await findTeacher(ctx, params);
    if (!one) throw new ValidationError(problem ?? 'No teacher with that name was found.');
    await staffAttendanceService.markManual({ employeeId: one.employeeId, status: 'absent' }, ctx);
    return { name: one.fullName };
  },
  describeResult: (r): ActionResultSummary => ({ summary: `${r.name} marked absent for today.` }),
};

// ── 4. Send a notice (in-app) to teachers or parents ─────────────────────────

const noticeSchema = z.object({
  audience: wordField(['teachers', 'all_parents', 'class_parents', 'absent_students_parents'], 'teachers'),
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(5).default(''),
  title: z.string().trim().min(1).max(120).default('Notice from the Principal'),
  message: z.string().trim().max(1000).default(''),
});
type NoticeParams = z.infer<typeof noticeSchema>;

/** Parent login accounts to notify, plus how many students that covers. */
async function resolveNoticeRecipients(ctx: AuthContext, p: NoticeParams): Promise<{ userIds: string[]; students: number; teacherIds: string[] }> {
  if (p.audience === 'teachers') {
    return { userIds: [], students: 0, teacherIds: await allTeacherIds(ctx.schoolId) };
  }
  let studentIds: string[];
  if (p.audience === 'absent_students_parents') {
    const rows = await Attendance.find({ schoolId: ctx.schoolId, date: todayISO(), status: 'absent', isDeleted: false })
      .select('studentId').lean<{ studentId: string }[]>();
    studentIds = rows.map((r) => r.studentId);
  } else {
    const q: Record<string, unknown> = { schoolId: ctx.schoolId, isDeleted: false, admissionStatus: { $in: ['active', 'enrolled'] } };
    if (p.audience === 'class_parents') {
      // No class named is nobody, never everybody.
      if (!p.className) return { userIds: [], students: 0, teacherIds: [] };
      q.class = { $in: classNameVariants(p.className) };
      if (p.section) q.section = p.section.toUpperCase();
    }
    studentIds = (await Student.find(q).select('_id').lean<{ _id: unknown }[]>()).map((s) => String(s._id));
  }
  const parents = studentIds.length
    ? await User.find({ schoolId: ctx.schoolId, role: 'parent', linkedStudentIds: { $in: studentIds } }).select('_id').lean<{ _id: unknown }[]>()
    : [];
  return { userIds: parents.map((u) => String(u._id)), students: studentIds.length, teacherIds: [] };
}

const AUDIENCE_LABEL: Record<NoticeParams['audience'], string> = {
  teachers: 'All teachers', all_parents: 'All parents', class_parents: 'Parents of one class',
  absent_students_parents: "Parents of today's absent students",
};

const noticeStops = (p: NoticeParams) => [
  p.audience === 'class_parents' && !p.className && 'Say which class. Press Edit to add it.',
  !p.message && 'The notice text is empty. Press Edit to add what you want to say.',
];

export const sendNoticeAction: ActionDefinition<NoticeParams, { recipients: number; students: number; noLogin?: number }, { sent: number; missed?: number; label: string }> = {
  id: 'SEND_NOTICE',
  description: 'Send a notice / message in the app to teachers, all parents, one class\'s parents, or the parents of today\'s absent students — "send a notice to all parents about tomorrow\'s holiday", "message parents of absent students".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: noticeSchema,
  paramsShapeDescription: `
Fields:
- audience ("teachers" | "all_parents" | "class_parents" | "absent_students_parents").
- className (string, grade only like "5") and section (letter) — only for class_parents.
- title (string): a short heading. message (string): the notice text, written clearly from what the Principal said (translate nothing; keep their language).`.trim(),
  async buildPreview(ctx, params) {
    if (params.audience === 'teachers') {
      const { reached, noLogin } = await teachersReached(ctx.schoolId);
      return { recipients: reached, students: 0, noLogin };
    }
    const r = await resolveNoticeRecipients(ctx, params);
    return { recipients: r.userIds.length, students: r.students };
  },
  describePreview(preview, params): ActionPreview {
    const one = params.audience === 'teachers' ? 'teacher' : 'parent account';
    const notes = cardNotes([
      ...noticeStops(params),
      !preview.recipients && 'No one with an app login was found for this audience, so nobody would receive it.',
    ], [
      preview.recipients > 0 && `This will be sent to ${count(preview.recipients, one)} right away and cannot be undone.`,
      !!preview.noLogin && `${count(preview.noLogin, 'teacher')} without an app login will not get it.`,
      params.audience !== 'teachers' && preview.students > preview.recipients && 'Only parents with an app login get in-app notices; WhatsApp is not used here.',
    ]);
    return {
      title: 'Send notice',
      fields: [
        { key: 'audience', label: 'To', value: AUDIENCE_LABEL[params.audience], type: 'text', editable: false },
        ...(params.audience === 'class_parents' ? [
          { key: 'className', label: 'Class', value: params.className, type: 'text' as const, editable: true },
          { key: 'section', label: 'Section', value: params.section, type: 'text' as const, editable: true }] : []),
        { key: 'title', label: 'Title', value: params.title, type: 'text', editable: true },
        { key: 'message', label: 'Message', value: params.message, type: 'textarea', editable: true },
        { key: 'recipients', label: 'Will reach', value: count(preview.recipients, one), type: 'text', editable: false, live: true },
      ],
      ...notes,
    };
  },
  async execute(ctx, params) {
    const problem = noticeStops(params).find(Boolean);
    if (problem) throw new ValidationError(problem);
    const r = await resolveNoticeRecipients(ctx, params);
    const label = AUDIENCE_LABEL[params.audience];
    if (params.audience === 'teachers') {
      const { sent } = (await notificationService.sendToTeachers({ teacherIds: r.teacherIds, type: 'message', title: params.title, body: params.message }, ctx));
      return { sent, label };
    }
    const { sent, missed } = await sendToEach(r.userIds, (userId) =>
      notificationService.sendToUser({ recipientUserId: userId, type: 'message', title: params.title, body: params.message }, ctx));
    return { sent, missed, label };
  },
  describeResult: (r): ActionResultSummary => ({ summary: `Notice sent to ${r.sent} recipient${r.sent === 1 ? '' : 's'} (${r.label.toLowerCase()}).${missedNote(r.missed)}`, notifiedCount: r.sent }),
};

// ── 5. Send a WhatsApp broadcast to parents via n8n / WhatsApp ───────────────

const parentBroadcastAudienceSchema = z.enum(['all_parents', 'class_parents', 'absent_today']).default('all_parents');
const parentStops = (p: { audience: string; className: string }) =>
  p.audience === 'class_parents' && !p.className && 'Say which class. Press Edit to add it.';
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const phones = (n: number) => `${n} parent phone${n === 1 ? '' : 's'}`;
const PARENT_AUDIENCE_LABEL: Record<z.infer<typeof parentBroadcastAudienceSchema>, string> = {
  all_parents: 'All parents',
  class_parents: 'Parents of one class',
  absent_today: "Parents of today's absent students",
};

const whatsAppBroadcastSchema = z.object({
  audience: parentBroadcastAudienceSchema,
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(5).default(''),
  message: z.string().trim().max(2000).default(''),
});
type WhatsAppBroadcastParams = z.infer<typeof whatsAppBroadcastSchema>;

export const sendWhatsAppBroadcastAction: ActionDefinition<
  WhatsAppBroadcastParams,
  { recipients: number },
  { totalRecipients: number; label: string; provider: string }
> = {
  id: 'SEND_WHATSAPP_BROADCAST',
  description:
    'Send a WhatsApp message to all parents, one class\'s parents, or parents of today\'s absent students via n8n / WhatsApp — ' +
    '"send a WhatsApp message to all parents about tomorrow\'s holiday", "whatsapp class 6A parents", "whatsapp parents of absent students".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: whatsAppBroadcastSchema,
  paramsShapeDescription: `
Fields:
- audience ("all_parents" | "class_parents" | "absent_today").
- className (string, grade like "6") and section (letter like "A") — only for class_parents.
- message (string): the WhatsApp message text to send to parents.`.trim(),
  async buildPreview(ctx, params) {
    const list = await communicationService.resolveBroadcastStudents(ctx.schoolId, params.audience, params.className, params.section);
    return { recipients: list.length };
  },
  describePreview(preview, params): ActionPreview {
    const notes = cardNotes([
      parentStops(params),
      !params.message && 'The WhatsApp message is empty. Press Edit to add what you want to say.',
      !preview.recipients && 'No parent phone numbers were found for this audience.',
    ], [preview.recipients > 0 && `Pressing Confirm sends a WhatsApp message to ${phones(preview.recipients)} right away. It cannot be undone.`]);
    return {
      title: 'Send WhatsApp to parents',
      fields: [
        { key: 'audience', label: 'Audience', value: PARENT_AUDIENCE_LABEL[params.audience], type: 'text', editable: false },
        ...(params.audience === 'class_parents'
          ? [
              { key: 'className', label: 'Class', value: params.className, type: 'text' as const, editable: true },
              { key: 'section', label: 'Section', value: params.section, type: 'text' as const, editable: true },
            ]
          : []),
        { key: 'message', label: 'WhatsApp Message', value: params.message, type: 'textarea', editable: true },
        { key: 'recipients', label: 'Parent Phones', value: phones(preview.recipients), type: 'text', editable: false, live: true },
      ],
      ...notes,
    };
  },
  async execute(ctx, params) {
    const problem = parentStops(params) || (!params.message && 'The WhatsApp message is empty.');
    if (problem) throw new ValidationError(problem);
    const res = await communicationService.bulkWhatsApp(params, ctx);
    return { totalRecipients: res.totalRecipients, label: PARENT_AUDIENCE_LABEL[params.audience], provider: res.provider };
  },
  describeResult: (r): ActionResultSummary => ({
    summary: `WhatsApp broadcast queued via ${r.provider} for ${r.totalRecipients} parent${r.totalRecipients === 1 ? '' : 's'} (${r.label.toLowerCase()}).`,
    notifiedCount: r.totalRecipients,
  }),
};

// ── 6. Trigger an AI Voice Call broadcast to parents via n8n / Vapi ──────────

const callBroadcastSchema = z.object({
  audience: parentBroadcastAudienceSchema,
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(5).default(''),
  script: z.string().trim().max(2000).default('Hello, this is an important announcement from the school administration.'),
  voiceUrl: z.string().trim().max(2048).default(''),
});
type CallBroadcastParams = z.infer<typeof callBroadcastSchema>;

export const callParentsBroadcastAction: ActionDefinition<
  CallBroadcastParams,
  { recipients: number },
  { totalRecipients: number; label: string; provider: string }
> = {
  id: 'CALL_PARENTS_BROADCAST',
  description:
    'Place an automated AI voice call to all parents, one class\'s parents, or parents of today\'s absent students via n8n / calling agent — ' +
    '"call all parents about tomorrow\'s PTM", "send a voice call to all parents", "call parents of absent students".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: callBroadcastSchema,
  paramsShapeDescription: `
Fields:
- audience ("all_parents" | "class_parents" | "absent_today").
- className (string, grade like "6") and section (letter like "A") — only for class_parents.
- script (string): what the AI voice agent should say on the call.
- voiceUrl (string, optional): URL of a pre-generated voice audio file if provided.`.trim(),
  async buildPreview(ctx, params) {
    const list = await communicationService.resolveBroadcastStudents(ctx.schoolId, params.audience, params.className, params.section);
    return { recipients: list.length };
  },
  describePreview(preview, params): ActionPreview {
    const notes = cardNotes([
      parentStops(params),
      !params.script && 'Add what the call should say.',
      !preview.recipients && 'No parent phone numbers were found for this audience.',
    ], [preview.recipients > 0 && `Pressing Confirm starts automated calls to ${phones(preview.recipients)} right away. It cannot be undone.`]);
    return {
      title: 'Automated call to parents',
      fields: [
        { key: 'audience', label: 'Audience', value: PARENT_AUDIENCE_LABEL[params.audience], type: 'text', editable: false },
        ...(params.audience === 'class_parents'
          ? [
              { key: 'className', label: 'Class', value: params.className, type: 'text' as const, editable: true },
              { key: 'section', label: 'Section', value: params.section, type: 'text' as const, editable: true },
            ]
          : []),
        { key: 'script', label: 'Call Script / Message', value: params.script, type: 'textarea', editable: true },
        { key: 'voiceUrl', label: 'Pre-generated Voice Audio URL (optional)', value: params.voiceUrl, type: 'text', editable: true },
        { key: 'recipients', label: 'Parent Phones', value: phones(preview.recipients), type: 'text', editable: false, live: true },
      ],
      ...notes,
    };
  },
  async execute(ctx, params) {
    const problem = parentStops(params) || (!params.script && 'Add what the call should say.');
    if (problem) throw new ValidationError(problem);
    const res = await communicationService.bulkCall(
      {
        audience: params.audience,
        className: params.className || undefined,
        section: params.section || undefined,
        script: params.script,
        voiceUrl: params.voiceUrl || undefined,
      },
      ctx,
    );
    return { totalRecipients: res.totalRecipients, label: PARENT_AUDIENCE_LABEL[params.audience], provider: res.provider };
  },
  describeResult: (r): ActionResultSummary => ({
    summary: `AI voice call broadcast queued via ${r.provider} for ${r.totalRecipients} parent${r.totalRecipients === 1 ? '' : 's'} (${r.label.toLowerCase()}).`,
    notifiedCount: r.totalRecipients,
  }),
};
