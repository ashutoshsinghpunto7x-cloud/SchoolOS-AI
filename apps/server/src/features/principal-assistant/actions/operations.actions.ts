import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, cardNotes } from '../action-registry';
import { choose, settle, Choice } from '../action-choice';
import { dateField, optionalDate, optionalPeriod, optionalTime, pickField, wordField } from '../action-fields';
import { missedNote, sendToEach } from '../action-notify';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { classNameVariants } from '../../../lib/class-name';
import { ValidationError } from '../../../middlewares/errorHandler';
import { attendanceRepository } from '../../attendance/attendance.repository';
import { timetableService, NeedsSubstituteEntry } from '../../timetable/timetable.service';
import { periodSlotRepository } from '../../timetable/timetable.period.repository';
import { Teacher } from '../../teachers/teacher.model';
import { SchoolEvent } from '../../events/event.model';
import { eventService } from '../../events/event.service';
import { FeeRecord } from '../../fees/fee.model';
import { User } from '../../users/user.model';
import { notificationService } from '../../notifications/notification.service';

// ── Operations actions: substitute assignment, event edit/cancel, fee reminders ──
// Same contract as office.actions.ts — previews never mutate; execute re-resolves
// everything server-side and calls the real feature service.

const todayISO = () => attendanceRepository.todayString();
const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

// ── 1. Assign a substitute teacher to an uncovered period ────────────────────

const substituteSchema = z.object({
  substituteName: z.string().trim().max(120).default(''),
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(5).default(''),
  period: optionalPeriod,
  date: dateField(todayISO),
  pick: pickField,
  pickPeriod: pickField,
});
type SubstituteParams = z.infer<typeof substituteSchema>;

async function resolveSubstitute(ctx: AuthContext, p: SubstituteParams) {
  const [needed, slots, teachers] = await Promise.all([
    timetableService.getNeedsSubstitute(ctx.schoolId, p.date),
    periodSlotRepository.findAll(ctx.schoolId),
    Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, employmentStatus: 'active' })
      .sort({ fullName: 1 }).select('fullName').limit(500).lean<{ _id: unknown; fullName: string }[]>(),
  ]);
  const slotName = new Map(slots.map((s) => [String(s._id), s]));
  const teaching = slots.filter((s) => !s.isBreak).sort((a, b) => a.orderIndex - b.orderIndex);
  const wanted = teaching.find((s) => new RegExp(`^period\\s*${p.period}$`, 'i').test(s.name.trim())) ?? teaching[p.period - 1];
  const wantedSlotId = wanted ? String(wanted._id) : '';
  const classes = p.className ? new Set(classNameVariants(p.className).map((c) => c.toLowerCase())) : null;
  const periods = needed.filter((n) => {
    if (classes && !classes.has(n.class.toLowerCase())) return false;
    if (p.section && n.section.toUpperCase() !== p.section.toUpperCase()) return false;
    if (p.period && n.slotId !== wantedSlotId) return false;
    return true;
  });
  const teacher = choose(teachers, {
    typed: p.substituteName, pick: p.pick, id: (t) => String(t._id), name: (t) => t.fullName,
    ask: 'Tell me which teacher should cover.', none: `No active teacher called "${p.substituteName}" was found.`,
  });
  const label = (n: NeedsSubstituteEntry) => `${n.class}-${n.section}, ${slotName.get(n.slotId)?.name ?? 'period'}, ${n.subjectName} (${n.originalTeacherName})`;
  const period = settle(periods, [], {
    typed: `${p.className}${p.section} ${p.period || ''} ${p.date}`, pick: p.pickPeriod, key: 'pickPeriod',
    id: (n) => `${n.timetableId}|${n.slotId}`, name: label,
    ask: '', none: 'No uncovered period matches. Nothing needs a substitute for those details.',
  });
  if (periods.length > 1 && period.problem) period.problem = `${periods.length} periods need a teacher. Tap the one to cover.`;
  if (period.field) period.field.label = 'Which period';
  return { teacher, period, slotName };
}

export const assignSubstituteAction: ActionDefinition<SubstituteParams, Awaited<ReturnType<typeof resolveSubstitute>>, { summary: string }> = {
  id: 'ASSIGN_SUBSTITUTE',
  description: 'Assign a teacher to cover a period that has no teacher (because of leave/absence) — "assign Rahul sir to class 6A period 3", "6A ke period 2 mein Mrs Gupta ko substitute lagao".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: substituteSchema,
  paramsShapeDescription: `
Fields:
- substituteName (string): the teacher who will COVER the period, name only.
- className (string, grade only like "6") and section (letter): the class that needs cover.
- period (integer): the period number, 0 if not stated.
- date (YYYY-MM-DD): the day; today if not stated.`.trim(),
  async buildPreview(ctx, params) { return resolveSubstitute(ctx, params); },
  describePreview(preview, params): ActionPreview {
    const { teacher, period } = preview;
    const one = period.one;
    return {
      title: 'Assign substitute',
      target: one && teacher.one ? `${one.timetableId}|${one.slotId}|${String(teacher.one._id)}` : undefined,
      fields: [
        ...(teacher.field ? [teacher.field] : []),
        ...(period.field ? [period.field] : []),
        { key: 'substituteName', label: teacher.field ? 'You asked for' : 'Substitute teacher', value: teacher.one?.fullName ?? params.substituteName, type: 'text', editable: true },
        { key: 'className', label: 'Class', value: one?.class ?? params.className, type: 'text', editable: true },
        { key: 'section', label: 'Section', value: one?.section ?? params.section, type: 'text', editable: true },
        { key: 'period', label: 'Period', value: one ? (preview.slotName.get(one.slotId)?.name ?? '') : (params.period || ''), type: 'text', editable: true },
        { key: 'date', label: 'Date', value: params.date, type: 'date', editable: true },
        ...(one ? [{ key: 'for', label: 'Covering for', value: `${one.originalTeacherName} (${one.subjectName})`, type: 'text' as const, editable: false }] : []),
      ],
      ...cardNotes([teacher.problem, period.problem]),
    };
  },
  async execute(ctx, params) {
    const { teacher, period, slotName } = await resolveSubstitute(ctx, params);
    const n = period.one;
    const t = teacher.one;
    if (!t || !n) throw new ValidationError(teacher.problem ?? period.problem ?? 'No uncovered period matches.');
    // createSubstitute rejects a substitute who is already busy in that period and alerts the teacher.
    await timetableService.createSubstitute({
      timetableId: n.timetableId, class: n.class, section: n.section, date: n.date, dayOfWeek: n.dayOfWeek,
      slotId: n.slotId, subjectName: n.subjectName,
      originalTeacherId: n.originalTeacherId, originalTeacherName: n.originalTeacherName,
      substituteTeacherId: String(t._id), substituteTeacherName: t.fullName,
      reason: n.absenceReason === 'leave' ? 'On leave' : 'Absent',
    }, ctx);
    return { summary: `${t.fullName} will cover Class ${n.class}-${n.section}, ${slotName.get(n.slotId)?.name ?? 'the period'} on ${n.date} (for ${n.originalTeacherName}). They have been alerted.` };
  },
  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};

// ── 2. Reschedule or cancel an event ─────────────────────────────────────────

const editEventSchema = z.object({
  titleQuery: z.string().trim().max(200).default(''),
  operation: wordField(['reschedule', 'cancel'], 'reschedule'),
  newDate: optionalDate,
  newTime: optionalTime,
  pick: pickField,
});
type EditEventParams = z.infer<typeof editEventSchema>;
interface EventHit { _id: unknown; title: string; eventType: string; startDate: Date; endDate: Date; startTime?: string; status: string }

const day = (d: Date) => d.toISOString().slice(0, 10);

async function findEvent(ctx: AuthContext, p: EditEventParams): Promise<Choice<EventHit>> {
  const upcoming = await SchoolEvent.find({
    schoolId: ctx.schoolId, isDeleted: false, status: { $in: ['draft', 'scheduled', 'published'] }, endDate: { $gte: new Date(`${todayISO()}T00:00:00`) },
  }).sort({ startDate: 1 }).limit(200).select('title eventType startDate endDate startTime status').lean<EventHit[]>();
  return choose(upcoming, {
    typed: p.titleQuery, pick: p.pick, id: (e) => String(e._id), name: (e) => e.title,
    also: (e) => `${e.eventType.replace(/_/g, ' ')}${e.eventType === 'ptm' ? ' parent teacher meeting' : ''}`,
    label: (e) => `${e.title}, ${day(e.startDate)}`, offerAll: true,
    ask: 'Tell me which event.', none: `No upcoming event called "${p.titleQuery}" was found.`,
  });
}
const eventStops = (c: Choice<EventHit>, p: EditEventParams) => [
  c.problem, p.operation === 'reschedule' && !p.newDate && !p.newTime && 'Give the new date or time. Press Edit to add it.',
];

export const editEventAction: ActionDefinition<EditEventParams, Choice<EventHit>, { summary: string }> = {
  id: 'EDIT_EVENT',
  description: 'Reschedule (new date/time) or cancel an EXISTING event, holiday or PTM — "move the PTM to 12 December", "cancel the sports day", "annual function ko 20 tarikh par karo".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: editEventSchema,
  paramsShapeDescription: `
Fields:
- titleQuery (string): words from the existing event's title, e.g. "PTM" or "sports day".
- operation ("reschedule" | "cancel").
- newDate (YYYY-MM-DD): the new date, only for reschedule; null if not stated.
- newTime (HH:MM, 24-hour): the new start time, only if stated.`.trim(),
  buildPreview: findEvent,
  describePreview(choice, params): ActionPreview {
    const { one, field } = choice;
    return {
      title: params.operation === 'cancel' ? 'Cancel event' : 'Reschedule event',
      target: one ? String(one._id) : undefined,
      fields: [
        ...(field ? [field] : []),
        { key: 'titleQuery', label: field ? 'You asked for' : 'Event', value: one?.title ?? params.titleQuery, type: 'text', editable: true },
        { key: 'operation', label: 'Do', value: params.operation, type: 'choice', editable: true,
          options: [{ value: 'reschedule', label: 'Move' }, { value: 'cancel', label: 'Cancel the event' }] },
        ...(one ? [{ key: 'current', label: 'Currently', value: `${day(one.startDate)}${one.startTime ? ` at ${one.startTime}` : ''}`, type: 'text' as const, editable: false }] : []),
        ...(params.operation === 'reschedule' ? [
          { key: 'newDate', label: 'New date', value: params.newDate ?? '', type: 'date' as const, editable: true },
          { key: 'newTime', label: 'New time', value: params.newTime ?? '', type: 'time' as const, editable: true }] : []),
      ],
      ...cardNotes(eventStops(choice, params), [
        params.operation === 'cancel' && 'Cancelling marks the event as cancelled on the calendar.',
        params.operation === 'reschedule' && !!params.newDate && params.newDate < todayISO() && `${params.newDate} has already passed.`,
      ]),
    };
  },
  async execute(ctx, params) {
    const choice = await findEvent(ctx, params);
    const problem = eventStops(choice, params).find(Boolean);
    if (problem || !choice.one) throw new ValidationError(problem || 'No upcoming event with that name was found.');
    const { one } = choice;
    const id = String(one._id);
    if (params.operation === 'cancel') {
      await eventService.updateStatus(id, { status: 'cancelled' }, ctx);
      return { summary: `"${one.title}" on ${day(one.startDate)} has been cancelled.` };
    }
    const spanDays = Math.round((one.endDate.getTime() - one.startDate.getTime()) / 86400000);
    const patch: Record<string, unknown> = {};
    if (params.newDate) {
      patch.startDate = params.newDate;
      const end = new Date(`${params.newDate}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + spanDays);
      patch.endDate = end.toISOString().slice(0, 10);
    }
    if (params.newTime) patch.startTime = params.newTime;
    await eventService.updateEvent(id, patch, ctx);
    return { summary: `"${one.title}" moved to ${params.newDate ?? day(one.startDate)}${params.newTime ? ` at ${params.newTime}` : ''}.` };
  },
  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};

// ── 3. Fee reminder to defaulters (in-app, to parent accounts) ───────────────

const feeReminderSchema = z.object({
  // The card shows "All classes" for the whole school, so that text comes back when it is edited.
  className: z.string().trim().max(20).default('').transform((v) => (/^all\b/i.test(v) ? '' : v)),
  section: z.string().trim().max(5).default(''),
  message: z.string().trim().max(500).default(''),
});
type FeeReminderParams = z.infer<typeof feeReminderSchema>;

async function resolveDefaulters(ctx: AuthContext, p: FeeReminderParams) {
  const match: Record<string, unknown> = {
    schoolId: ctx.schoolId, isDeleted: false, balance: { $gt: 0 }, status: { $in: ['pending', 'overdue', 'partially_paid'] },
  };
  if (p.className) match.class = { $in: classNameVariants(p.className) };
  if (p.section) match.section = p.section.toUpperCase();
  const rows = await FeeRecord.aggregate<{ _id: string; studentName: string; total: number }>([
    { $match: match }, { $group: { _id: '$studentId', studentName: { $first: '$studentName' }, total: { $sum: '$balance' } } },
  ]);
  const parents = rows.length
    ? await User.find({ schoolId: ctx.schoolId, role: 'parent', linkedStudentIds: { $in: rows.map((r) => r._id) } })
        .select('_id linkedStudentIds').lean<{ _id: unknown; linkedStudentIds: string[] }[]>()
    : [];
  const amountByStudent = new Map(rows.map((r) => [r._id, r]));
  return { students: rows.length, totalDue: rows.reduce((s, r) => s + r.total, 0), parents, amountByStudent };
}

export const feeReminderAction: ActionDefinition<FeeReminderParams, Awaited<ReturnType<typeof resolveDefaulters>>, { sent: number; missed: number; students: number }> = {
  id: 'SEND_FEE_REMINDER',
  description: 'Send an in-app fee reminder to the parents of students who have unpaid fees, optionally for one class — "send fee reminders to defaulters", "class 8 ke fee defaulters ko reminder bhejo".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: feeReminderSchema,
  paramsShapeDescription: `
Fields:
- className (string, grade only like "8"): only for one class; empty for the whole school.
- section (letter): only if stated.
- message (string): an extra line to add, only if the Principal gave one; else empty.`.trim(),
  async buildPreview(ctx, params) { return resolveDefaulters(ctx, params); },
  describePreview(preview, params): ActionPreview {
    const notes = cardNotes([
      !preview.students && 'No students with unpaid fees were found for this selection.',
      preview.students > 0 && !preview.parents.length && 'None of these students has a parent app login, so nobody would receive it.',
    ], [preview.parents.length > 0
      && `This will be sent to ${preview.parents.length} parent account${preview.parents.length === 1 ? '' : 's'} right away and cannot be undone. Each parent sees only their own child's due amount.`]);
    return {
      title: 'Send fee reminder',
      fields: [
        { key: 'className', label: 'Class', value: params.className || 'All classes', type: 'text', editable: true },
        { key: 'section', label: 'Section', value: params.section, type: 'text', editable: true },
        { key: 'message', label: 'Extra line (optional)', value: params.message, type: 'textarea', editable: true },
        { key: 'students', label: 'Students with dues', value: `${preview.students} (total ${inr(preview.totalDue)})`, type: 'text', editable: false, live: true },
        { key: 'recipients', label: 'Will reach', value: `${preview.parents.length} parent account${preview.parents.length === 1 ? '' : 's'}`, type: 'text', editable: false, live: true },
      ],
      ...notes,
    };
  },
  async execute(ctx, params) {
    const r = await resolveDefaulters(ctx, params);
    const { sent, missed } = await sendToEach(r.parents, async (parent) => {
      const owed = parent.linkedStudentIds.map((id) => r.amountByStudent.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
      const body = owed.map((o) => `${o.studentName}: ${inr(o.total)} due`).join('; ') + (params.message ? `. ${params.message}` : '. Please pay at the earliest.');
      await notificationService.sendToUser({ recipientUserId: String(parent._id), type: 'message', title: 'Fee reminder', body }, ctx);
    });
    return { sent, missed, students: r.students };
  },
  describeResult: (r): ActionResultSummary => ({
    summary: `Fee reminder sent to ${r.sent} parent account${r.sent === 1 ? '' : 's'} (${r.students} students with dues).${missedNote(r.missed)}`, notifiedCount: r.sent,
  }),
};
