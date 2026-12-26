// ── One named person's attendance, or one pupil's payments, over the days asked ──
// "Riya's attendance this month" must never be answered with the whole school's
// figure. Every day missed is listed, so "why" is answered as far as the register goes.

import type { AuthContext } from '../../lib/auth-context';
import { Attendance } from '../attendance/attendance.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { FeePayment } from '../fees/fee.payment.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { Teacher } from '../teachers/teacher.model';
import { cap, dates, list, spanName } from './day-answer.data';
import type { DayQuestion } from './day-question';
import { escapeRegex } from './query-params';
import { normalize } from './nlu/normalize';
import { resolveWhen, stripWhen } from './nlu/when';
import { readSlots } from './nlu/slots';
import { findPupil, isMissing } from './student-compare.data';
import type { PupilRef } from './student-compare';
import { PRESENT_LIKE } from './compare-answer.data';

const pct = (n: number, of: number): string => `${Math.round((n / of) * 1000) / 10}%`;
const day = (d: string, hindi: boolean): string => new Date(`${d}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "Why?" or "and last week?" straight after one pupil's attendance, as a full question about them. */
export function ownDaysFollowUp(message: string, earlier: { student: { name: string } | null; module: string | null; lastUserQuery: string | null }, today: string): string | null {
  if (!earlier.student || earlier.module !== 'attendance') return null;
  const t = message.replace(/[?？.!।,]/g, ' ').trim();
  if (/^(?:(?:but|and|aur|और) )?(?:why|kyon|kyun|kyu|क्यों)$/i.test(t)) {
    const last = earlier.lastUserQuery?.replace(/[?？.!।]+\s*$/, '');
    return last && resolveWhen(last, today) ? last : null;
  }
  const rest = normalize(stripWhen(t)).text.replace(/\b(?:and|aur|what|about|in|for|on|of|ka|ki|ke|me|ko|the|hai|batao)\b/g, ' ').trim();
  return resolveWhen(t, today) && !rest ? `${earlier.student.name} attendance ${t}` : null;
}

export interface OwnDays { reply: string; pupil: PupilRef | null }

/** Null when nobody is named, so the question is about the school or a class. */
export async function answerOwnDays(ctx: AuthContext, message: string, q: DayQuestion, hindi: boolean): Promise<OwnDays | null> {
  if (q.person || q.gender || q.followUp) return null;
  const [name, another] = readSlots(message, attendanceRepository.todayString()).nameCandidates;
  if (!name || another) return null;
  const found = name.honorific ? null : await findPupil(ctx, { name, known: null, className: q.className, section: q.section }, hindi);
  if (isMissing(found)) {
    const teacher = await teacherDays(ctx, name.text, q, hindi);
    return teacher ? { reply: teacher, pupil: null } : typeof found === 'string' ? { reply: found, pupil: null } : null;
  }
  if (typeof found === 'string') return { reply: found, pupil: null };
  const today = attendanceRepository.todayString();
  const span = spanName(q, today, hindi);
  const who = `${found!.fullName} (${found!.class}-${found!.section})`;
  const pupil: PupilRef = { name: found!.fullName, className: found!.class, section: found!.section };
  const { from, to } = dates(q);
  if (from > today) return { reply: hindi ? `${span} अभी आया नहीं है, इसलिए ${who} के लिए कुछ दर्ज नहीं है।` : `${cap(span)} hasn't happened yet, so nothing is recorded for ${who}.`, pupil };

  if (q.ask === 'fees' || q.ask === 'payers') {
    const rows = await FeePayment.find({ schoolId: ctx.schoolId, isDeleted: false, studentId: String(found!._id), paymentDate: { $gte: new Date(`${from}T00:00:00+05:30`), $lte: new Date(`${to}T23:59:59.999+05:30`) } })
      .sort({ paymentDate: 1 }).select('amount paymentDate').lean<{ amount: number; paymentDate: Date }[]>();
    if (!rows.length) return { reply: hindi ? `${who}, ${span}: कोई फीस जमा नहीं हुई।` : `${who}, ${span}: no fees were paid.`, pupil };
    const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
    const lines = rows.map((r) => `${day(new Date(new Date(r.paymentDate).getTime() + 330 * 60_000).toISOString().slice(0, 10), hindi)}: ${money(r.amount)}`);
    const total = money(rows.reduce((n, r) => n + r.amount, 0));
    return { reply: `${hindi ? `${who}, ${span}: ${total} फीस जमा हुई।` : `${who}, ${span}: ${total} paid in fees.`}\n${list(lines, hindi)}`, pupil };
  }

  const rows = await Attendance.find({ schoolId: ctx.schoolId, isDeleted: false, studentId: String(found!._id), date: { $gte: from, $lte: to } })
    .sort({ date: 1 }).select('date status note').lean<{ date: string; status: string; note?: string }[]>();
  return { reply: writeOwnDays(who, span, rows, q.when.kind === 'day', hindi), pupil };
}

/** Kept free of the database so the wording and the arithmetic can be tested. */
export function writeOwnDays(who: string, span: string, rows: { date: string; status: string; note?: string }[], oneDay: boolean, hindi: boolean): string {
  if (!rows.length) return hindi ? `${who}, ${span}: उपस्थिति दर्ज नहीं हुई है।` : `${who}, ${span}: no attendance is recorded.`;
  const STATUS: Record<string, [string, string]> = {
    present: ['present', 'उपस्थित'], late: ['came late', 'देर से आए'], half_day: ['half day', 'आधा दिन'], absent: ['absent', 'अनुपस्थित'], leave_approved: ['on approved leave', 'मंज़ूर छुट्टी पर'],
  };
  const word = (s: string) => STATUS[s]?.[hindi ? 1 : 0] ?? s.replace(/_/g, ' ');
  if (oneDay) return `${who}, ${span}: ${word(rows[0].status)}${rows[0].note ? ` (${rows[0].note})` : ''}${hindi ? '।' : '.'}`;
  const came = rows.filter((r) => PRESENT_LIKE.includes(r.status)).length;
  const lines = [hindi ? `${who}, ${span}: उपस्थिति ${pct(came, rows.length)}, ${rows.length} में से ${came} दिन आए।` : `${who}, ${span}: ${pct(came, rows.length)} attendance, came on ${came} of ${rows.length} marked days.`];
  const late = rows.filter((r) => r.status === 'late').map((r) => day(r.date, hindi));
  if (late.length) lines.push(`- ${hindi ? 'देर से आए' : 'Late on'}: ${late.join(', ')}`);
  const missed = rows.filter((r) => !PRESENT_LIKE.includes(r.status));
  if (missed.length) {
    const shown = missed.slice(0, 15).map((r) => `${day(r.date, hindi)}${r.status === 'leave_approved' ? (hindi ? ' (मंज़ूर छुट्टी)' : ' (approved leave)') : ''}${r.note ? ` (${r.note})` : ''}`).join(', ');
    const rest = missed.length > 15 ? (hindi ? ` और ${missed.length - 15} दिन` : ` and ${missed.length - 15} more`) : '';
    lines.push(`- ${hindi ? 'नहीं आए' : 'Away on'}: ${shown}${rest}`);
    if (!missed.some((r) => r.note || r.status === 'leave_approved')) lines.push(hindi ? '- वजह दर्ज नहीं है।' : '- No reason was noted.');
  }
  return lines.join('\n');
}

/** A teacher over several days, out of the days anyone checked in. */
async function teacherDays(ctx: AuthContext, name: string, q: DayQuestion, hindi: boolean): Promise<string | null> {
  if (q.when.kind === 'day' || q.ask === 'fees' || q.ask === 'payers') return null;
  const found = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, $and: name.split(/\s+/).filter(Boolean).map((w) => ({ fullName: new RegExp(`(^|\\s)${escapeRegex(w)}`, 'i') })) })
    .limit(5).select('fullName employeeId').lean<{ fullName: string; employeeId: string }[]>();
  if (!found.length) return null;
  if (found.length > 1) {
    const all = found.map((t) => t.fullName).join(', ');
    return hindi ? `"${name}" नाम के एक से ज़्यादा शिक्षक हैं: ${all}। पूरा नाम लिखकर पूछिए।` : `More than one teacher is called "${name}": ${all}. Ask again with the full name.`;
  }
  const { from, to } = dates(q);
  const rows = await StaffAttendanceRecord.find({ schoolId: ctx.schoolId, date: { $gte: from, $lte: to }, status: { $in: PRESENT_LIKE } }).select('employeeId date').lean<{ employeeId: string; date: string }[]>();
  const open = [...new Set(rows.map((r) => r.date))].sort();
  const span = spanName(q, attendanceRepository.todayString(), hindi);
  const who = found[0].fullName;
  if (!open.length) return hindi ? `${who}, ${span}: कोई चेक-इन दर्ज नहीं है।` : `${who}, ${span}: no check-ins are recorded.`;
  const own = new Set(rows.filter((r) => r.employeeId === found[0].employeeId).map((r) => r.date));
  const missed = open.filter((d) => !own.has(d));
  const came = open.length - missed.length;
  const head = hindi ? `${who}, ${span}: ${open.length} में से ${came} दिन आए (${pct(came, open.length)})।` : `${who}, ${span}: came on ${came} of ${open.length} recorded days (${pct(came, open.length)}).`;
  return missed.length ? `${head}\n- ${hindi ? 'चेक-इन नहीं' : 'No check-in on'}: ${missed.slice(0, 15).map((d) => day(d, hindi)).join(', ')}` : head;
}
