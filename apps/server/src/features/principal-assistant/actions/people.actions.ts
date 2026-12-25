import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, cardNotes } from '../action-registry';
import { choose, settle, Choice } from '../action-choice';
import { dateField, pickField, wordField } from '../action-fields';
import { findStudents } from '../people.data';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { ValidationError } from '../../../middlewares/errorHandler';
import { attendanceRepository } from '../../attendance/attendance.repository';
import { Candidate } from '../../candidates/candidate.model';
import { candidateService } from '../../candidates/candidate.service';
import { User } from '../../users/user.model';
import { receptionTaskService } from '../../reception-tasks/reception-task.service';
import { Student } from '../../students/student.model';
import { attendanceService } from '../../attendance/attendance.service';

// ── Hiring decision, reception task, student excused ─────────────────────────
// Same contract as office.actions.ts: previews never mutate; execute re-resolves
// the single target and calls the real feature service.

const todayISO = () => attendanceRepository.todayString();

// ── 1. Decide on a job candidate ─────────────────────────────────────────────

const candidateSchema = z.object({
  candidateName: z.string().trim().max(120).default(''),
  decision: wordField(['', 'review', 'select', 'hold', 'reject'], ''),
  reason: z.string().trim().max(500).default(''),
  pick: pickField,
});
type CandidateParams = z.infer<typeof candidateSchema>;
interface CandHit { _id: unknown; name: string; positionApplied: string; status: string }

async function findCandidate(ctx: AuthContext, p: CandidateParams): Promise<Choice<CandHit>> {
  const open = await Candidate.find({ schoolId: ctx.schoolId, isDeleted: false, status: { $nin: ['selected', 'rejected'] } })
    .sort({ createdAt: -1 }).limit(500).select('name positionApplied status').lean<CandHit[]>();
  return choose(open, {
    typed: p.candidateName, pick: p.pick, id: (c) => String(c._id), name: (c) => c.name, label: (c) => `${c.name} (${c.positionApplied})`, offerAll: true,
    ask: 'Tell me which candidate.', none: `No open candidate called "${p.candidateName}" was found (already selected or rejected ones are left out).`,
  });
}

const DECISION_LABEL: Record<CandidateParams['decision'], string> = {
  '': 'Decide on a candidate', review: 'Move to under review', select: 'Select for the job', hold: 'Put on hold', reject: 'Reject',
};
const candidateStops = (c: Choice<CandHit>, p: CandidateParams) => [
  c.problem, !p.decision && 'Choose what to decide.', p.decision === 'reject' && !p.reason && 'A reason is needed to reject. Press Edit to add it.',
];

export const reviewCandidateAction: ActionDefinition<CandidateParams, Choice<CandHit>, { summary: string }> = {
  id: 'REVIEW_CANDIDATE',
  description: 'Decide on a job candidate (a CV in hiring): select, hold, reject, or move to under review — "select Priya Verma for the maths post", "reject Rahul, not enough experience", "hold Neha\'s application".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: candidateSchema,
  paramsShapeDescription: `
Fields:
- candidateName (string): the candidate's name.
- decision ("review" | "select" | "hold" | "reject"): "select" for select/hire/shortlist-for-job, "hold" for hold/wait, "reject" for reject/decline, "review" for start reviewing / under review; null if not stated.
- reason (string): the reason for a rejection, else empty.`.trim(),
  buildPreview: findCandidate,
  describePreview(choice, params): ActionPreview {
    const { one, field } = choice;
    return {
      title: DECISION_LABEL[params.decision],
      target: one ? String(one._id) : undefined,
      fields: [
        ...(field ? [field] : []),
        { key: 'candidateName', label: field ? 'You asked for' : 'Candidate', value: one?.name ?? params.candidateName, type: 'text', editable: true },
        { key: 'decision', label: 'Decision', value: params.decision, type: 'choice', editable: true, options: [
          { value: 'select', label: 'Select' }, { value: 'hold', label: 'Hold' }, { value: 'review', label: 'Under review' }, { value: 'reject', label: 'Reject' }] },
        ...(one ? [
          { key: 'position', label: 'Position', value: one.positionApplied, type: 'text' as const, editable: false },
          { key: 'current', label: 'Current status', value: one.status.replace(/_/g, ' '), type: 'text' as const, editable: false }] : []),
        ...(params.decision === 'reject' ? [{ key: 'reason', label: 'Reason', value: params.reason, type: 'textarea' as const, editable: true }] : []),
      ],
      ...cardNotes(candidateStops(choice, params), [
        (params.decision === 'select' || params.decision === 'reject') && 'Selecting or rejecting is a final decision and cannot be changed from here.',
      ]),
    };
  },
  async execute(ctx, params) {
    const choice = await findCandidate(ctx, params);
    const problem = candidateStops(choice, params).find(Boolean);
    if (problem || !choice.one || !params.decision) throw new ValidationError(problem || 'No open candidate with that name was found.');
    const { one } = choice;
    const id = String(one._id);
    if (params.decision === 'review') await candidateService.markUnderReview(id, ctx);
    else if (params.decision === 'select') await candidateService.setFinalDecision(id, { decision: 'selected' }, ctx);
    else if (params.decision === 'hold') await candidateService.setFinalDecision(id, { decision: 'hold' }, ctx);
    else await candidateService.setFinalDecision(id, { decision: 'rejected', rejectionReason: params.reason }, ctx);
    const word = { review: 'moved to under review', select: 'selected', hold: 'put on hold', reject: 'rejected' }[params.decision];
    return { summary: `${one.name} (${one.positionApplied}) ${word}.` };
  },
  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};

// ── 2. Assign a reception task ───────────────────────────────────────────────

const taskSchema = z.object({
  assigneeName: z.string().trim().max(120).default(''),
  title: z.string().trim().max(200).default(''),
  priority: wordField(['low', 'medium', 'high', 'urgent'], 'medium'),
  dueDate: dateField(todayISO),
  pick: pickField,
});
type TaskParams = z.infer<typeof taskSchema>;
interface UserHit { _id: unknown; firstName: string; lastName: string; role: string }

const personName = (u: UserHit) => `${u.firstName} ${u.lastName}`.trim();

async function findAssignee(ctx: AuthContext, p: TaskParams): Promise<Choice<UserHit>> {
  const people = await User.find({ schoolId: ctx.schoolId, role: { $in: ['reception', 'incharge'] }, status: 'active' })
    .limit(200).select('firstName lastName role').lean<UserHit[]>();
  return choose(people, {
    typed: p.assigneeName, pick: p.pick, id: (u) => String(u._id), name: personName, also: (u) => `${u.role} front office desk`,
    label: (u) => `${personName(u)} (${u.role})`, offerAll: true,
    ask: 'Tell me who should do it.', none: `No active reception / front-office user called "${p.assigneeName}" was found.`,
  });
}
const taskStops = (c: Choice<UserHit>, p: TaskParams) => [
  c.problem, !p.title && 'Say what the task is.', p.dueDate < todayISO() && 'That due date has already passed.',
];

export const assignReceptionTaskAction: ActionDefinition<TaskParams, Choice<UserHit>, { summary: string }> = {
  id: 'ASSIGN_RECEPTION_TASK',
  description: 'Give a task to a front-office / reception staff member — "ask Pooja to call the pending follow-ups today", "reception ko task do: collect admission forms by Friday". (A plain chat message to reception → SEND_STAFF_MESSAGE.)',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: taskSchema,
  paramsShapeDescription: `
Fields:
- assigneeName (string): the staff member who should do it.
- title (string): the task, short and clear, from what the Principal said.
- priority ("low"|"medium"|"high"|"urgent"): "medium" unless they said urgent/important.
- dueDate (YYYY-MM-DD): the deadline; today if not stated.`.trim(),
  buildPreview: findAssignee,
  describePreview(choice, params): ActionPreview {
    const { one, field } = choice;
    return {
      title: 'Assign task',
      target: one ? String(one._id) : undefined,
      fields: [
        ...(field ? [field] : []),
        { key: 'assigneeName', label: field ? 'You asked for' : 'Assign to', value: one ? personName(one) : params.assigneeName, type: 'text', editable: true },
        { key: 'title', label: 'Task', value: params.title, type: 'textarea', editable: true },
        { key: 'priority', label: 'Priority', value: params.priority, type: 'choice', editable: true, options: [
          { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }, { value: 'urgent', label: 'Urgent' }] },
        { key: 'dueDate', label: 'Due', value: params.dueDate, type: 'date', editable: true },
      ],
      ...cardNotes(taskStops(choice, params)),
    };
  },
  async execute(ctx, params) {
    const choice = await findAssignee(ctx, params);
    const problem = taskStops(choice, params).find(Boolean);
    if (problem || !choice.one) throw new ValidationError(problem || 'No reception user with that name was found.');
    const { one } = choice;
    await receptionTaskService.createTask({ title: params.title, priority: params.priority, dueDate: params.dueDate, assignedToId: String(one._id) }, ctx);
    return { summary: `Task "${params.title}" assigned to ${personName(one)}, due ${params.dueDate}. They have been notified.` };
  },
  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};

// ── 3. Mark a student excused (approved leave) ───────────────────────────────

const excuseSchema = z.object({
  studentName: z.string().trim().max(120).default(''),
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(5).default(''),
  date: dateField(todayISO),
  note: z.string().trim().max(300).default(''),
  pick: pickField,
});
type ExcuseParams = z.infer<typeof excuseSchema>;
interface StudentHit { _id: unknown; fullName: string; class: string; section: string }

async function findStudent(ctx: AuthContext, p: ExcuseParams): Promise<Choice<StudentHit>> {
  const r = await findStudents(ctx, p.studentName, { studentName: p.studentName || null, className: p.className || null, section: p.section.toUpperCase() || null });
  const students = await Student.find({
    _id: { $in: r.students.map((s) => s._id) }, schoolId: ctx.schoolId, isDeleted: false, admissionStatus: { $in: ['active', 'enrolled'] },
  }).sort({ fullName: 1 }).select('fullName class section').lean<StudentHit[]>();
  // Found only by dropping the class that was named, or by a similar name: not certain.
  const sure = !r.partial && !r.relaxedClass;
  return settle(sure ? students : [], students, {
    typed: `${p.studentName} ${p.className}${p.section}`.trim(), pick: p.pick, id: (s) => String(s._id), name: (s) => s.fullName,
    label: (s) => `${s.fullName} (${s.class}${s.section})`,
    ask: 'Tell me which student.', none: `No active student called "${p.studentName}"${p.className ? ` was found in Class ${p.className}${p.section}` : ' was found'}.`,
  });
}
/** A slip like 2029 for 2027 must not land in the register. */
const EXCUSE_AHEAD_DAYS = 90;
const daysAhead = (date: string) => Math.round((Date.parse(date) - Date.parse(todayISO())) / 86400000);
const excuseStops = (c: Choice<StudentHit>, p: ExcuseParams) => [
  p.studentName ? c.problem : 'Tell me which student.',
  daysAhead(p.date) > EXCUSE_AHEAD_DAYS && `${p.date} is more than ${EXCUSE_AHEAD_DAYS} days away. Please check the date.`,
];

export const markStudentExcusedAction: ActionDefinition<ExcuseParams, Choice<StudentHit>, { summary: string }> = {
  id: 'MARK_STUDENT_EXCUSED',
  description: 'Mark a student as on approved leave / excused for a day in attendance — "mark Riya excused today, she is sick", "Aman ko kal ke liye leave de do".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: excuseSchema,
  paramsShapeDescription: `
Fields:
- studentName (string): the student's name only.
- className (string, grade only like "6") and section (letter): only if stated.
- date (YYYY-MM-DD): the day; today if not stated.
- note (string): the reason if given, else empty.`.trim(),
  buildPreview: findStudent,
  describePreview(choice, params): ActionPreview {
    const { one, field } = choice;
    return {
      title: 'Mark student excused',
      target: one ? String(one._id) : undefined,
      fields: [
        ...(field ? [field] : []),
        { key: 'studentName', label: field ? 'You asked for' : 'Student', value: one?.fullName ?? params.studentName, type: 'text', editable: true },
        { key: 'className', label: 'Class', value: one?.class ?? params.className, type: 'text', editable: true },
        { key: 'section', label: 'Section', value: one?.section ?? params.section, type: 'text', editable: true },
        { key: 'date', label: 'Date', value: params.date, type: 'date', editable: true },
        { key: 'note', label: 'Reason', value: params.note, type: 'text', editable: true },
      ],
      ...cardNotes(excuseStops(choice, params), [params.date < todayISO() && `${params.date} has passed: this changes that day's attendance.`]),
    };
  },
  async execute(ctx, params) {
    const choice = await findStudent(ctx, params);
    const problem = excuseStops(choice, params).find(Boolean);
    if (problem || !choice.one) throw new ValidationError(problem || 'No active student with that name was found.');
    const s = choice.one;
    await attendanceService.markSingle({
      studentId: String(s._id), class: s.class, section: s.section, date: params.date, status: 'leave_approved', note: params.note || undefined,
    }, ctx);
    return { summary: `${s.fullName} (${s.class}${s.section}) marked excused (approved leave) for ${params.date}.` };
  },
  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};
