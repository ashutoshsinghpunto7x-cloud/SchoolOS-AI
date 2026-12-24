import { TermReportCard } from '../term-report-cards/term-report-card.model';
import { studentRepository } from '../students/student.repository';
import { parentWorkspaceService, type AcademicsBundle } from '../parent-workspace/parent-workspace.service';
import { AuthContext } from '../../lib/auth-context';
import { extractQueryParams } from './query-params';
import { findStudents } from './people.data';
import type { ConversationState } from './conversation-state';

const REPORT_CARD = /\breport\s*cards?\b|रिपोर्ट\s*कार्ड/i;
const NOT_A_VIEW = /\b(?:templates?|print\s+all|generate|create|publish|send|whatsapp|message|pending|how\s+many)\b/i;
/** Asks for the school's full printed sheet rather than the short card parents see. */
const DETAILED = /\b(?:detail(?:ed|s)?|full|complete|official|print(?:ed|able)?|pdf|download|school\s+format|poor[ai]|vistar|vistrit)\b|विस्तार|विस्तृत|पूरा|पूरी|डिटेल/i;

export function isReportCardRequest(message: string): boolean {
  return REPORT_CARD.test(message) && !NOT_A_VIEW.test(message);
}

export const wantsDetailedCard = (message: string): boolean => DETAILED.test(message);

/** "Show the detailed one" straight after a student's card, spelled out with that student's name. */
export function detailedCardFollowUp(message: string, state: ConversationState): string | null {
  if (!state.student || !state.lastUserQuery || !isReportCardRequest(state.lastUserQuery)) return null;
  if (!wantsDetailedCard(message) || NOT_A_VIEW.test(message) || message.trim().split(/\s+/).length > 8) return null;
  // "full attendance", "fee details": a different subject, not more of the card.
  if (/attend|fees?\b|dues|profile|phone|leave|timetable|उपस्थिति|हाज़िरी|फीस|फ़ीस/i.test(message)) return null;
  const { name, className, section } = state.student;
  return `detailed report card of ${name}${className ? ` (class ${className}${section ?? ''})` : ''}`;
}

/** What the chat needs to draw the card parents see. */
export interface ReportCardView {
  academics: AcademicsBundle;
  rollNumber?: string;
  /** The full printed sheet, when one has been made. */
  detailPath?: string;
}

export type ReportCardAnswer = { reply: string } & (
  | { kind: 'summary'; reportCard: ReportCardView }
  | { kind: 'detailed'; path: string; label: string }
);

/**
 * The report card of the one student named in the message: the parent-style results by
 * default, the full printed sheet when it is asked for (or when no results are published).
 * Null when nobody is named, the name is not a single certain match, or there is nothing to
 * show — normal routing then asks which student, or shows their marks.
 */
export async function findReportCard(ctx: AuthContext, message: string, hindi: boolean): Promise<ReportCardAnswer | null> {
  const q = await extractQueryParams(message, ctx);
  if (!q.studentName) return null;
  const { students, partial } = await findStudents(ctx, message, q);
  if (students.length !== 1 || partial) return null;
  const s = students[0];
  const studentId = String(s._id);
  const card = await TermReportCard.findOne({ schoolId: ctx.schoolId, studentId })
    .sort({ academicYear: -1 }).select('class section academicYear').lean();
  const detailPath = card
    ? ['/term-report-cards', card.class, card.section, card.academicYear, 'student', studentId]
      .map((part, i) => (i === 0 ? part : encodeURIComponent(part))).join('/')
    : undefined;

  if (!detailPath || !wantsDetailedCard(message)) {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    const academics = student && await parentWorkspaceService.academicsOf(ctx, student);
    // The parent screen shows this year and the year before; older results alone would be an empty card.
    const latest = academics?.exams.find((e) => e.year >= academics.currentYear - 1);
    if (academics && latest) {
      const cls = `${s.class}${s.section}`;
      const pct = latest.overallPercentage;
      const reply = hindi
        ? `${s.fullName} (कक्षा ${cls}) का रिपोर्ट कार्ड${pct === undefined ? '।' : `: ${latest.examNameHi} में ${pct}%।`}`
        : `${s.fullName}'s report card (class ${cls})${pct === undefined ? '.' : `: ${pct}% in ${latest.examName}.`}`;
      return { kind: 'summary', reply, reportCard: { academics, rollNumber: student.rollNumber, detailPath } };
    }
  }

  if (!card || !detailPath) return null;
  return {
    kind: 'detailed',
    reply: `Opening ${s.fullName}'s report card (class ${s.class}${s.section}, ${card.academicYear})…`,
    path: detailPath,
    label: `${s.fullName}'s report card`,
  };
}
