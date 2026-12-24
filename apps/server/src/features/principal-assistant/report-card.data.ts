import { TermReportCard } from '../term-report-cards/term-report-card.model';
import { AuthContext } from '../../lib/auth-context';
import { extractQueryParams } from './query-params';
import { findStudents } from './people.data';

const REPORT_CARD = /\breport\s*cards?\b|रिपोर्ट\s*कार्ड/i;
const NOT_A_VIEW = /\b(?:templates?|print\s+all|generate|create|publish|send|whatsapp|message|pending|how\s+many)\b/i;

export function isReportCardRequest(message: string): boolean {
  return REPORT_CARD.test(message) && !NOT_A_VIEW.test(message);
}

/**
 * The newest term report card of the one student named in the message. Null when nobody
 * is named, the name is not a single certain match, or no card exists — normal routing
 * then asks which student, or shows their marks.
 */
export async function findReportCard(ctx: AuthContext, message: string): Promise<{ reply: string; path: string; label: string } | null> {
  const q = await extractQueryParams(message, ctx);
  if (!q.studentName) return null;
  const { students, partial } = await findStudents(ctx, message, q);
  if (students.length !== 1 || partial) return null;
  const s = students[0];
  const studentId = String(s._id);
  const card = await TermReportCard.findOne({ schoolId: ctx.schoolId, studentId })
    .sort({ academicYear: -1 }).select('class section academicYear').lean();
  if (!card) return null;
  const path = ['/term-report-cards', card.class, card.section, card.academicYear, 'student', studentId]
    .map((part, i) => (i === 0 ? part : encodeURIComponent(part))).join('/');
  return { reply: `Opening ${s.fullName}'s report card (class ${s.class}${s.section}, ${card.academicYear})…`, path, label: `${s.fullName}'s report card` };
}
