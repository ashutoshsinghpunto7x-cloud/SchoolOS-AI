import crypto from 'crypto';
import QRCode from 'qrcode';
import { termReportCardRepository } from './term-report-card.repository';
import { reportCardTemplateRepository } from '../report-card-templates/report-card-template.repository';
import { env } from '../../config/env';
import {
  ITermReportCard, ITermBlock, ITermSubjectRow, ITermAttendance, ITermReportCardSkillEntry, SkillGrade,
} from './term-report-card.model';
import { IReportCardTemplate, ITemplateExamSlot, ITemplateSubjectRow } from '../report-card-templates/report-card-template.model';
import {
  generateTermReportCardSchema, updateTermReportCardSchema, updateTermReportCardSkillsSchema, rosterQuerySchema,
  publishTermReportCardSchema, reopenTermReportCardSchema,
} from './term-report-card.validation';
import { User } from '../users/user.model';
import { notificationService } from '../notifications/notification.service';
import { logger } from '../../lib/logger';
import { studentRepository } from '../students/student.repository';
import { Student } from '../students/student.model';
import { marksRepository } from '../marks/marks.repository';
import { IMarks } from '../marks/marks.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { behaviorRecordRepository } from '../behavior/behavior-record.repository';
import { NotFoundError, ValidationError, ForbiddenError } from '../../middlewares/errorHandler';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import { PromotionStatus } from '../report-cards/report-card.model';
import { eq } from '../../lib/mongo-eq';

// ── Helpers ───────────────────────────────────────────────────────────────────

function scoreFromMarks(m: IMarks | undefined): number | undefined {
  return m && m.result !== 'na' && typeof m.total === 'number' ? m.total : undefined;
}

/** Fetches every subject's Marks for one student+exam in a single query — callers
 *  (buildTermBlock) look subjects up from this in memory instead of re-querying per
 *  subject. Was previously a per-(exam, subject) query inside buildTermBlock's subject
 *  loop: since unitTest1ExamId/unitTest2ExamId/mainExamId are the same for every subject
 *  in a term, that redundantly re-ran the identical query once per subject (21 times for
 *  a 21-subject template) — ~63 DB round trips per student per term, times every student
 *  in computeClassStats, made class-wide report-card generation take minutes. */
async function findMarksForExam(schoolId: string, examId: string | undefined, studentId: string): Promise<IMarks[]> {
  if (!examId) return [];
  return marksRepository.findByStudentExam(schoolId, examId, studentId);
}

/** Where a term block reads one student's marks for one exam from. */
type MarksLoader = (examId: string | undefined, studentId: string) => Promise<IMarks[]>;

const perStudentLoader = (schoolId: string): MarksLoader => (examId, studentId) => findMarksForExam(schoolId, examId, studentId);

/**
 * Reads each exam's marks for the whole class in ONE query and serves every
 * student from memory: a class of 40 costs 6 queries instead of 240 (R3). A
 * student with nothing under this class+section for an exam (moved section
 * mid-year) falls back to a direct per-student read, so no marks are lost.
 */
function classMarksLoader(schoolId: string, cls: string, section: string): MarksLoader {
  const cache = new Map<string, Promise<Map<string, IMarks[]>>>();
  return async (examId, studentId) => {
    if (!examId) return [];
    let byStudent = cache.get(examId);
    if (!byStudent) {
      byStudent = marksRepository.findByClassExam(schoolId, examId, cls, section).then((rows) => {
        const m = new Map<string, IMarks[]>();
        for (const row of rows) {
          const list = m.get(row.studentId);
          if (list) list.push(row); else m.set(row.studentId, [row]);
        }
        return m;
      });
      cache.set(examId, byStudent);
    }
    return (await byStudent).get(studentId) ?? findMarksForExam(schoolId, examId, studentId);
  };
}

/** Marks a parent can already see on the results page. */
// 'submitted' counts as final: the teacher has handed the marks in. The live
// school never uses the approve step, so requiring it made every card warn.
const FINAL_MARK_STATES = new Set(['submitted', 'approved', 'published', 'locked']);

/** "English, Hindi, Maths and 15 more" — keeps one warning line readable. */
export function listSubjects(names: string[], max = 4): string {
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

/** Best-of-two-unit-tests merge for one term. Never fabricates a total when
 *  the main exam score is still missing — surfaces a warning instead, so a
 *  teacher can generate the card after only Unit Test 1 exists and regenerate
 *  once more marks land without losing anything.
 *
 *  `existingRows` are this term's subject rows from the card as it stood before
 *  this (re)generate — any row already flagged `manuallyCorrected` (via "Fix a
 *  mark") is carried over untouched instead of being overwritten from Marks, so
 *  regenerating to pick up newly-entered marks elsewhere never wipes a correction. */
async function buildTermBlock(
  schoolId: string, studentId: string, template: IReportCardTemplate, slot: ITemplateExamSlot, termLabel: string,
  existingRows: ITermSubjectRow[],
  loader: MarksLoader = perStudentLoader(schoolId),
): Promise<{ block: Omit<ITermBlock, 'attendance'>; warnings: string[] }> {
  const warnings: string[] = [];
  const subjectRows: ITermSubjectRow[] = [];
  let termTotalObtained = 0;
  let termTotalMax = 0;
  const existingBySubjectId = new Map(existingRows.map((r) => [r.subjectId, r]));

  // One query per exam slot (not per subject) — see findMarksForExam.
  const [ut1Marks, ut2Marks, mainMarks] = await Promise.all([
    loader(slot.unitTest1ExamId, studentId),
    loader(slot.unitTest2ExamId, studentId),
    loader(slot.mainExamId, studentId),
  ]);
  // Subjects whose marks on this card are still drafts or reopened (R5).
  const notFinal: string[] = [];
  // Half-filled subjects, collected so each term gets one line per kind
  // instead of one warning per subject (live cards carried ~44 each).
  const noUnitTest: string[] = [];
  const noMainExam: string[] = [];
  // Falls back to the row's `marksSubjectName` alias when a lookup by the
  // report card's own display name comes up empty — the exam/timetable
  // this class's marks are entered against doesn't always call a subject
  // the same thing the report card displays it as (e.g. row "Science/EVS"
  // but marks entered under "Science").
  const findFor = (records: IMarks[], subject: ITemplateSubjectRow) =>
    records.find((r) => r.subjectName === subject.name)
    ?? (subject.marksSubjectName ? records.find((r) => r.subjectName === subject.marksSubjectName) : undefined);

  for (const subject of template.subjects) {
    const subjectId = subject._id.toString();
    const existingRow = existingBySubjectId.get(subjectId);
    const termMaxMarks = subject.unitTestMaxMarks + subject.mainExamMaxMarks;

    if (existingRow?.manuallyCorrected) {
      subjectRows.push({ ...existingRow, subjectName: subject.name, unitTestMaxMarks: subject.unitTestMaxMarks, mainExamMaxMarks: subject.mainExamMaxMarks, termMaxMarks });
      if (existingRow.termTotal != null && (existingRow.evaluationType === 'marks' || existingRow.evaluationType === 'both')) {
        termTotalObtained += existingRow.termTotal;
        termTotalMax += termMaxMarks;
      }
      continue;
    }

    const ut1 = findFor(ut1Marks, subject);
    const ut2 = findFor(ut2Marks, subject);
    const main = findFor(mainMarks, subject);
    if ([ut1, ut2, main].some((m) => m && m.result !== 'na' && !FINAL_MARK_STATES.has(m.workflowStatus))) notFinal.push(subject.name);

    const unitTest1Score = scoreFromMarks(ut1);
    const unitTest2Score = scoreFromMarks(ut2);
    const bestUnitTestScore =
      unitTest1Score != null && unitTest2Score != null
        ? Math.max(unitTest1Score, unitTest2Score)
        : unitTest1Score ?? unitTest2Score ?? undefined;
    const mainExamScore = scoreFromMarks(main);

    const termTotal = bestUnitTestScore != null && mainExamScore != null ? bestUnitTestScore + mainExamScore : undefined;

    // A subject with nothing at all entered this term (e.g. an optional subject this student
    // doesn't take) is simply skipped — no warning, and it's already left out of the totals.
    // Only a half-filled subject (one score but not the other) is worth flagging.
    const nothingEntered = bestUnitTestScore == null && mainExamScore == null && !main?.grade;
    if (!nothingEntered) {
      if (bestUnitTestScore == null) noUnitTest.push(subject.name);
      if (mainExamScore == null) noMainExam.push(subject.name);
    }

    subjectRows.push({
      subjectId,
      subjectName: subject.name,
      evaluationType: subject.evaluationType,
      unitTestMaxMarks: subject.unitTestMaxMarks,
      mainExamMaxMarks: subject.mainExamMaxMarks,
      unitTest1Score,
      unitTest2Score,
      bestUnitTestScore,
      mainExamScore,
      termTotal,
      termMaxMarks,
      grade: main?.grade,
      result: main?.result ?? 'na',
    });

    if (termTotal != null && (subject.evaluationType === 'marks' || subject.evaluationType === 'both')) {
      termTotalObtained += termTotal;
      termTotalMax += termMaxMarks;
    }
  }

  const termPercentage = termTotalMax > 0 ? Math.round((termTotalObtained / termTotalMax) * 10000) / 100 : 0;
  if (noUnitTest.length) warnings.push(`${termLabel}: no Unit Test score yet for ${noUnitTest.length === 1 ? '' : `${noUnitTest.length} subjects — `}${listSubjects(noUnitTest)}`);
  if (noMainExam.length) warnings.push(`${termLabel}: main exam score not yet entered for ${noMainExam.length === 1 ? '' : `${noMainExam.length} subjects — `}${listSubjects(noMainExam)}`);
  if (notFinal.length) warnings.push(`${termLabel}: marks still in draft (not submitted by the teacher) for ${listSubjects(notFinal)}`);

  return {
    block: {
      unitTest1ExamId: slot.unitTest1ExamId,
      unitTest2ExamId: slot.unitTest2ExamId,
      mainExamId: slot.mainExamId,
      subjectRows,
      termTotalObtained,
      termTotalMax,
      termPercentage,
    },
    warnings,
  };
}

/** `existingAttendance` is this term's attendance from the card as it stood before this
 *  (re)generate — if it was flagged `manuallyCorrected` (via "Fix attendance"), it's carried
 *  over untouched instead of being recomputed from the Attendance module. */
async function buildTermAttendance(
  schoolId: string, studentId: string, slot: ITemplateExamSlot, warnings: string[], termLabel: string,
  existingAttendance: ITermAttendance | undefined,
  cls?: { class: string; section: string },
): Promise<ITermAttendance> {
  if (existingAttendance?.manuallyCorrected) return existingAttendance;

  // Missing term dates (full-year attendance) are a template setting, shown
  // once on the class roster rather than as a warning on every card.
  const [summary, firstEntry] = await Promise.all([
    attendanceRepository.getSummary(schoolId, { studentId, dateFrom: slot.startDate, dateTo: slot.endDate }),
    attendanceRepository.firstDateFor(schoolId, studentId, slot.startDate, slot.endDate),
  ]);
  // Working days = days the class register was taken (A6), counted from the
  // child's first entry so a late joiner (or a re-imported roster) is not
  // flagged for days before they were on the register. Fewer entries than
  // that means the child was skipped on some days — flag it.
  const classDays = cls && firstEntry
    ? await attendanceRepository.countClassWorkingDays(schoolId, cls.class, cls.section, firstEntry, slot.endDate)
    : 0;
  const workingDays = Math.max(classDays, summary.total);
  const missing = workingDays - summary.total;
  if (missing > 0) {
    warnings.push(`${termLabel}: no attendance entry on ${missing} of ${workingDays} class day${workingDays === 1 ? '' : 's'} (joined late or not marked)`);
  }
  return {
    workingDays,
    present: summary.present,
    absent: summary.absent,
    late: summary.late,
    halfDay: summary.half_day,
    leaveApproved: summary.leave_approved,
    percent: summary.attendanceRate,
  };
}

export const DEFAULT_PASS_PERCENT = 33;

export interface PassRule { passPercent?: number | null; subjectPassPercent?: number | null }

/** Each marks-evaluated subject's combined both-term % (only subjects with final-term marks). */
export function subjectCombinedPercents(
  first: Pick<ITermBlock, 'subjectRows'>, final: Pick<ITermBlock, 'subjectRows'>,
): { subjectName: string; percent: number }[] {
  const firstById = new Map(first.subjectRows.map((r) => [r.subjectId, r]));
  const out: { subjectName: string; percent: number }[] = [];
  for (const f of final.subjectRows) {
    if (f.evaluationType === 'grade' || typeof f.termTotal !== 'number' || !(f.termMaxMarks > 0)) continue;
    const a = firstById.get(f.subjectId);
    const aHas = a && typeof a.termTotal === 'number' && a.termMaxMarks > 0;
    const obtained = f.termTotal + (aHas ? a!.termTotal! : 0);
    const max = f.termMaxMarks + (aHas ? a!.termMaxMarks : 0);
    out.push({ subjectName: f.subjectName, percent: Math.round((obtained / max) * 10000) / 100 });
  }
  return out;
}

/**
 * Promotion from the template's rule: the grand average must reach the pass
 * mark (default 33 %), and — when the school sets a per-subject minimum —
 * every marks subject's combined % must reach it too. Pending until the
 * final term has marks.
 */
export function derivePromotionStatus(
  hasFinalTermData: boolean,
  grandAveragePercent: number,
  rule: PassRule = {},
  subjects: { percent: number }[] = [],
): PromotionStatus {
  if (!hasFinalTermData) return 'pending';
  const pass = typeof rule.passPercent === 'number' ? rule.passPercent : DEFAULT_PASS_PERCENT;
  if (grandAveragePercent < pass) return 'not_promoted';
  const perSubject = rule.subjectPassPercent;
  if (typeof perSubject === 'number' && subjects.some((s) => s.percent < perSubject)) return 'not_promoted';
  return 'promoted';
}

async function computeClassStats(
  schoolId: string, template: IReportCardTemplate, cls: string, section: string,
  loader: MarksLoader = classMarksLoader(schoolId, cls, section),
): Promise<{ averages: number[]; firstTermPercents: number[]; finalTermPercents: number[]; classSize: number }> {
  const students = await Student.find({ schoolId, class: eq(cls), section: eq(section), admissionStatus: 'active', isDeleted: false })
    .select('_id').lean<{ _id: unknown }[]>();

  // Per student this is already just 6 queries (3 exam slots x 2 terms, each one
  // query covering every subject — see findMarksForExam), so running the whole
  // class in parallel rather than one student at a time is safe and fast.
  const perStudent = await Promise.all(students.map(async (s) => {
    const studentId = String(s._id);
    // Classmate averages/ranks are a fresh read of the underlying Marks — not the
    // one card being viewed — so there's no "existing corrected rows" to carry over here.
    const [firstTerm, finalTerm] = await Promise.all([
      buildTermBlock(schoolId, studentId, template, template.examSlots.firstTerm, 'First Term', [], loader),
      buildTermBlock(schoolId, studentId, template, template.examSlots.finalTerm, 'Final Term', [], loader),
    ]);
    return { firstTerm, finalTerm };
  }));

  const averages: number[] = [];
  const firstTermPercents: number[] = [];
  const finalTermPercents: number[] = [];
  for (const { firstTerm, finalTerm } of perStudent) {
    const grandTotalMax = firstTerm.block.termTotalMax + finalTerm.block.termTotalMax;
    const grandTotalObtained = firstTerm.block.termTotalObtained + finalTerm.block.termTotalObtained;
    if (grandTotalMax > 0) {
      averages.push(Math.round((grandTotalObtained / grandTotalMax) * 10000) / 100);
    }
    if (firstTerm.block.termTotalMax > 0) firstTermPercents.push(firstTerm.block.termPercentage);
    if (finalTerm.block.termTotalMax > 0) finalTermPercents.push(finalTerm.block.termPercentage);
  }

  return { averages, firstTermPercents, finalTermPercents, classSize: students.length };
}

/** 1-based rank of `value` within `pool` (highest percentage = rank 1), or undefined if
 *  `value` didn't clear the max-marks bar that would have put it in the pool at all. */
function rankWithin(pool: number[], value: number, hasData: boolean): number | undefined {
  if (!hasData) return undefined;
  return [...pool].sort((a, b) => b - a).indexOf(value) + 1;
}

/** Re-derives a term block's totals from its (possibly just-corrected) subject rows — same
 *  best-of-two-unit-tests + evaluationType rules as buildTermBlock, but operating on rows already
 *  stored on the document instead of pulling fresh Marks records. */
function recomputeTermBlockTotals(block: ITermBlock): void {
  let termTotalObtained = 0;
  let termTotalMax = 0;
  for (const row of block.subjectRows) {
    row.bestUnitTestScore = row.unitTest1Score != null && row.unitTest2Score != null
      ? Math.max(row.unitTest1Score, row.unitTest2Score)
      : row.unitTest1Score ?? row.unitTest2Score ?? undefined;
    row.termTotal = row.bestUnitTestScore != null && row.mainExamScore != null ? row.bestUnitTestScore + row.mainExamScore : undefined;
    if (row.termTotal != null && (row.evaluationType === 'marks' || row.evaluationType === 'both')) {
      termTotalObtained += row.termTotal;
      termTotalMax += row.termMaxMarks;
    }
  }
  block.termTotalObtained = termTotalObtained;
  block.termTotalMax = termTotalMax;
  block.termPercentage = termTotalMax > 0 ? Math.round((termTotalObtained / termTotalMax) * 10000) / 100 : 0;
}

/** Re-derives just the "no Unit Test score yet" / "main exam score not yet entered" warnings
 *  for one term block, off its current (possibly just-corrected) subject rows — same rule
 *  buildTermBlock uses when generating from scratch. Used after a "Fix a mark" correction so
 *  the Review-before-publishing list shrinks to match what's actually still missing, instead
 *  of staying frozen at whatever it was when the card was first generated. */
function deriveSubjectRowWarnings(block: ITermBlock, termLabel: string): string[] {
  const warnings: string[] = [];
  for (const row of block.subjectRows) {
    if (row.bestUnitTestScore == null && row.mainExamScore == null && !row.grade) continue;
    if (row.bestUnitTestScore == null) warnings.push(`${row.subjectName}: no Unit Test score yet for ${termLabel}`);
    if (row.mainExamScore == null) warnings.push(`${row.subjectName}: main exam score not yet entered for ${termLabel}`);
  }
  return warnings;
}

const SUBJECT_WARNING_PATTERN = /: no Unit Test score yet for |: main exam score not yet entered for /;

/** Picks the grading-key label whose percentage band covers `percent`, or undefined if the
 *  key has no percentage-banded entries (or none of them cover it). Used to derive both the
 *  overall/subject grade and the SS1/SS2 skill grades from actual marks, rather than leaving
 *  them for someone to type in by hand. */
function gradeForPercent(gradingKey: IReportCardTemplate['gradingKey'], percent: number): string | undefined {
  return gradingKey.find((g) => g.minPercent != null && g.maxPercent != null && percent >= g.minPercent && percent <= g.maxPercent)?.label;
}

/** SS1/SS2 skill grades reflect the student's overall performance for that term — they're
 *  always (re)derived from the term's percentage against the template's grading key, never
 *  left as whatever was typed in previously, so they can't drift out of sync with the marks
 *  a mark correction just changed. `updateSkills` can still set a one-off override, but the
 *  next mark correction or regenerate recomputes over it. */
function reconcileSkills(
  template: IReportCardTemplate, firstTermPercent: number, finalTermPercent: number,
): ITermReportCardSkillEntry[] {
  const autoFirstTermGrade = gradeForPercent(template.gradingKey, firstTermPercent) as SkillGrade | undefined;
  const autoFinalTermGrade = gradeForPercent(template.gradingKey, finalTermPercent) as SkillGrade | undefined;
  const result: ITermReportCardSkillEntry[] = [];

  for (const section of template.skillSections) {
    for (const row of section.rows) {
      result.push({
        sectionId: section._id.toString(),
        sectionName: section.name,
        rowId: row._id.toString(),
        rowLabel: row.label,
        firstTermGrade: autoFirstTermGrade,
        finalTermGrade: autoFinalTermGrade,
      });
    }
  }

  return result;
}

/** Suggests the behaviour remark from the academic year's Behaviour Marking records
 *  ("2026-27" runs 1 Apr 2026 – 31 Mar 2027). No records → no suggestion, so the teacher picks. */
async function suggestBehaviourRemark(schoolId: string, studentId: string, academicYear: string): Promise<string | undefined> {
  const startYear = Number(academicYear.slice(0, 4));
  if (!Number.isFinite(startYear)) return undefined;
  const { positive, negative } = await behaviorRecordRepository.countByCategory(schoolId, studentId, `${startYear}-04-01`, `${startYear + 1}-03-31`);
  const total = positive + negative;
  if (total === 0) return undefined;
  const negShare = negative / total;
  if (negShare === 0) return positive >= 3 ? 'excellent' : 'very_good';
  if (negShare <= 0.15) return 'very_good';
  if (negShare <= 0.3) return 'good';
  if (negShare <= 0.5) return 'satisfactory';
  return 'needs_improvement';
}

// ── Publishing rules ──────────────────────────────────────────────────────────

/** A published card is what parents see: it changes only after an audited reopen. */
export function assertNotPublished(card: Pick<ITermReportCard, 'status'> | null | undefined): void {
  if (card?.status === 'published') {
    throw new ValidationError('This report card is published and locked. Reopen it first to make changes.');
  }
}

export function assertPublishable(
  card: Pick<ITermReportCard, 'isStale' | 'warnings'>,
  input: { acknowledgeWarnings?: boolean; reason?: string },
): void {
  if (card.isStale) {
    throw new ValidationError('Marks changed since this card was made. Regenerate it before publishing.');
  }
  if (card.warnings.length > 0) {
    if (!input.acknowledgeWarnings) {
      throw new ValidationError(`This card has ${card.warnings.length} item${card.warnings.length === 1 ? '' : 's'} to review. Fix them, or publish anyway with a reason.`);
    }
    if (!input.reason || input.reason.trim().length < 3) {
      throw new ValidationError('Give a reason for publishing a card that still has items to review.');
    }
  }
}

/** In-app notice to every parent login linked to the child. Never throws. */
async function notifyParentsOfPublish(card: ITermReportCard, ctx: AuthContext): Promise<void> {
  try {
    const [parents, student] = await Promise.all([
      User.find({ schoolId: ctx.schoolId, role: 'parent', linkedStudentIds: card.studentId, status: 'active' }).select('_id').lean(),
      Student.findOne({ _id: card.studentId, schoolId: ctx.schoolId }).select('fullName').lean<{ fullName?: string }>(),
    ]);
    const name = student?.fullName ?? 'Your child';
    for (const p of parents) {
      await notificationService.sendToUser({
        recipientUserId: String(p._id),
        type: 'report_card_published',
        title: 'Report card published',
        body: `${name}'s report card for ${card.academicYear} is ready to view.`,
        payload: { path: '/parent/academics/report-card', studentId: card.studentId, academicYear: card.academicYear },
      }, ctx);
    }
  } catch (err) {
    logger.error('Report card publish notification failed', { cardId: String(card._id), err });
  }
}

type ClassStats = Awaited<ReturnType<typeof computeClassStats>>;

/**
 * Builds and saves one student's card. `opts.loader` and `opts.classStats` let
 * a class-wide run share one marks read and one set of class ranks across
 * every card, so classmates' ranks agree with each other (R4).
 */
async function generateFor(
  student: { _id: unknown; class: string; section: string },
  academicYear: string,
  template: IReportCardTemplate,
  ctx: AuthContext,
  opts: { loader?: MarksLoader; classStats?: ClassStats } = {},
): Promise<ITermReportCard> {
  const studentId = String(student._id);
    // Fetched up front (not just for verificationToken, below) so a regenerate can carry
    // forward any row/attendance a teacher already corrected by hand instead of wiping it.
    const existing = await termReportCardRepository.findByStudentYear(ctx.schoolId, studentId, academicYear);
    assertNotPublished(existing);
    const loader = opts.loader ?? perStudentLoader(ctx.schoolId);

    const [firstTermResult, finalTermResult] = await Promise.all([
      buildTermBlock(ctx.schoolId, studentId, template, template.examSlots.firstTerm, 'First Term', existing?.firstTerm.subjectRows ?? [], loader),
      buildTermBlock(ctx.schoolId, studentId, template, template.examSlots.finalTerm, 'Final Term', existing?.finalTerm.subjectRows ?? [], loader),
    ]);

    const warnings = [...firstTermResult.warnings, ...finalTermResult.warnings];

    const firstTermAttendance = await buildTermAttendance(ctx.schoolId, studentId, template.examSlots.firstTerm, warnings, 'First Term', existing?.firstTerm.attendance, student);
    const finalTermAttendance = await buildTermAttendance(ctx.schoolId, studentId, template.examSlots.finalTerm, warnings, 'Final Term', existing?.finalTerm.attendance, student);

    const firstTerm: ITermBlock = { ...firstTermResult.block, attendance: firstTermAttendance };
    const finalTerm: ITermBlock = { ...finalTermResult.block, attendance: finalTermAttendance };

    const grandTotalObtained = firstTerm.termTotalObtained + finalTerm.termTotalObtained;
    const grandTotalMax = firstTerm.termTotalMax + finalTerm.termTotalMax;
    const grandAveragePercent = grandTotalMax > 0 ? Math.round((grandTotalObtained / grandTotalMax) * 10000) / 100 : 0;
    // Only derived once there's a grand total to derive it from — a grading key
    // with no percentage bands configured also leaves this unset (gradeForPercent
    // returns undefined), same as before percentage bands existed.
    const overallGrade = grandTotalMax > 0 ? gradeForPercent(template.gradingKey, grandAveragePercent) : undefined;

    const { averages, firstTermPercents, finalTermPercents, classSize } =
      opts.classStats ?? await computeClassStats(ctx.schoolId, template, student.class, student.section);
    const sorted = [...averages].sort((a, b) => b - a);
    const rank = grandTotalMax > 0 ? sorted.indexOf(grandAveragePercent) + 1 : undefined;

    firstTerm.rank = rankWithin(firstTermPercents, firstTerm.termPercentage, firstTerm.termTotalMax > 0);
    firstTerm.classSize = firstTerm.termTotalMax > 0 ? firstTermPercents.length : undefined;
    finalTerm.rank = rankWithin(finalTermPercents, finalTerm.termPercentage, finalTerm.termTotalMax > 0);
    finalTerm.classSize = finalTerm.termTotalMax > 0 ? finalTermPercents.length : undefined;

    const hasFinalTermData = finalTerm.termTotalMax > 0;
    const subjectPercents = subjectCombinedPercents(firstTerm, finalTerm);
    const promotionStatus = derivePromotionStatus(hasFinalTermData, grandAveragePercent, template, subjectPercents);


    const skills = reconcileSkills(
      template,
      firstTerm.termTotalMax > 0 ? firstTerm.termPercentage : NaN,
      finalTerm.termTotalMax > 0 ? finalTerm.termPercentage : NaN,
    );

    const saved = await termReportCardRepository.upsert({
      schoolId: ctx.schoolId,
      studentId,
      class: student.class,
      section: student.section,
      academicYear,
      templateId: template._id.toString(),
      firstTerm,
      finalTerm,
      grandTotalObtained,
      grandTotalMax,
      grandAveragePercent,
      overallGrade,
      skills,
      summary: { rank, classSize, promotionStatus },
      behaviourRemark: existing?.behaviourRemark ? undefined : await suggestBehaviourRemark(ctx.schoolId, studentId, academicYear),
      warnings,
      verificationToken: existing?.verificationToken ?? crypto.randomUUID(),
      generatedById: ctx.userId,
      generatedByName: ctx.displayName,
    });

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action: 'term_report_card.generated', resource: 'term_report_card',
      resourceId: saved._id.toString(), details: { studentId, academicYear, grandAveragePercent }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

  return saved;
}

// ── Service ───────────────────────────────────────────────────────────────────

export const termReportCardService = {
  async generate(rawInput: unknown, ctx: AuthContext): Promise<ITermReportCard> {
    const { studentId, academicYear } = generateTermReportCardSchema.parse(rawInput);

    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');

    const template = await reportCardTemplateRepository.findByClassYear(ctx.schoolId, student.class, academicYear);
    if (!template) throw new NotFoundError('Report card template');
    if (template.status !== 'published') {
      throw new ValidationError(`The report card template for class "${student.class}" (${academicYear}) is still a draft — publish it before generating cards`);
    }
    return generateFor(student, academicYear, template, ctx);
  },

  /**
   * Generates (or refreshes) every draft card in a class in one go, reading
   * the class's marks once and ranking every card from the same numbers.
   * Published cards are left alone; they change only after a reopen.
   */
  async generateClass(rawInput: unknown, ctx: AuthContext): Promise<{ generated: number; skippedPublished: number; failed: Array<{ studentId: string; fullName: string; error: string }>; withWarnings: number }> {
    const { class: cls, section, academicYear } = rosterQuerySchema.parse(rawInput);
    const template = await reportCardTemplateRepository.findByClassYear(ctx.schoolId, cls, academicYear);
    if (!template) throw new NotFoundError('Report card template');
    if (template.status !== 'published') {
      throw new ValidationError(`The report card template for class "${cls}" (${academicYear}) is still a draft — publish it before generating cards`);
    }
    const [students, cards] = await Promise.all([
      Student.find({ schoolId: ctx.schoolId, class: eq(cls), section: eq(section), admissionStatus: 'active', isDeleted: false })
        .select('_id fullName class section').lean<Array<{ _id: unknown; fullName: string; class: string; section: string }>>(),
      termReportCardRepository.findByClassYear(ctx.schoolId, cls, section, academicYear),
    ]);
    const published = new Set(cards.filter((c) => c.status === 'published').map((c) => c.studentId));
    const loader = classMarksLoader(ctx.schoolId, cls, section);
    const classStats = await computeClassStats(ctx.schoolId, template, cls, section, loader);

    let generated = 0;
    let withWarnings = 0;
    const failed: Array<{ studentId: string; fullName: string; error: string }> = [];
    for (const st of students) {
      const id = String(st._id);
      if (published.has(id)) continue;
      try {
        const card = await generateFor(st, academicYear, template, ctx, { loader, classStats });
        generated += 1;
        if (card.warnings.length) withWarnings += 1;
      } catch (err) {
        failed.push({ studentId: id, fullName: st.fullName, error: (err as Error).message });
      }
    }
    return { generated, skippedPublished: published.size, failed, withWarnings };
  },

  /**
   * Publishes every draft card in the class that is up to date and has
   * nothing to review; with acknowledgeWarnings + a reason it also publishes
   * cards that still have items to review. Stale cards are never published.
   */
  async publishClass(rawInput: unknown, ctx: AuthContext): Promise<{ published: number; skipped: Array<{ studentId: string; reason: string }> }> {
    const q = rosterQuerySchema.parse(rawInput);
    const opts = publishTermReportCardSchema.parse((rawInput as { acknowledgeWarnings?: boolean; reason?: string }) ?? {});
    const cards = await termReportCardRepository.findByClassYear(ctx.schoolId, q.class, q.section, q.academicYear);
    let published = 0;
    const skipped: Array<{ studentId: string; reason: string }> = [];
    for (const c of cards) {
      if (c.status === 'published') continue;
      try {
        assertPublishable(c, opts);
        await this.publish(String(c._id), opts, ctx);
        published += 1;
      } catch (err) {
        skipped.push({ studentId: c.studentId, reason: (err as Error).message });
      }
    }
    return { published, skipped };
  },

  async getById(id: string, ctx: AuthContext): Promise<ITermReportCard> {
    const card = await termReportCardRepository.findById(id, ctx.schoolId);
    if (!card) throw new NotFoundError('Term report card');
    return card;
  },

  async getQrImage(id: string, ctx: AuthContext): Promise<{ dataUri: string; verifyUrl: string }> {
    const card = await termReportCardRepository.findById(id, ctx.schoolId);
    if (!card) throw new NotFoundError('Term report card');

    const verifyUrl = `${env.FRONTEND_URL}/verify/term-report-card/${card.verificationToken}`;
    const dataUri = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 240 });
    return { dataUri, verifyUrl };
  },

  async getByStudentYear(studentId: string, academicYear: string, ctx: AuthContext): Promise<ITermReportCard | null> {
    return termReportCardRepository.findByStudentYear(ctx.schoolId, studentId, academicYear);
  },

  /** Public, unauthenticated — used by the QR-code verification page. Only
   *  ever returns a small, non-sensitive subset (no marks breakdown). */
  async verifyByToken(token: string): Promise<{
    studentName: string; class: string; section: string; academicYear: string;
    overallGrade?: string; promotionStatus: PromotionStatus; issuedAt: Date; schoolId: string;
  }> {
    const card = await termReportCardRepository.findByToken(token);
    if (!card) throw new NotFoundError('Term report card');

    const student = await studentRepository.findById(card.studentId, card.schoolId);
    if (!student) throw new NotFoundError('Term report card');

    return {
      studentName: student.fullName,
      class: card.class,
      section: card.section,
      academicYear: card.academicYear,
      overallGrade: card.overallGrade,
      promotionStatus: card.summary.promotionStatus,
      issuedAt: card.generatedAt,
      schoolId: card.schoolId,
    };
  },

  async update(id: string, rawInput: unknown, ctx: AuthContext): Promise<ITermReportCard> {
    const data = updateTermReportCardSchema.parse(rawInput);
    const card = await termReportCardRepository.findById(id, ctx.schoolId);
    if (!card) throw new NotFoundError('Term report card');
    assertNotPublished(card);

    // A teacher may correct subject marks and write their own class-teacher remark; the
    // principal's remark and parent feedback fields are leadership-only.
    const isLeadership = ctx.role === 'admin' || ctx.role === 'principal' || ctx.role === 'incharge';
    if (!isLeadership) {
      const leadershipOnlyFields = Object.keys(data).filter((k) => k === 'principalRemark' || k === 'parentFeedback');
      if (leadershipOnlyFields.length > 0) {
        throw new ForbiddenError('Only a principal can set the principal\'s remark or parent feedback.');
      }
    }

    if (data.subjectMarks !== undefined && data.subjectMarks.length > 0) {
      for (const correction of data.subjectMarks) {
        const block = correction.term === 'firstTerm' ? card.firstTerm : card.finalTerm;
        const row = block.subjectRows.find((r) => r.subjectName === correction.subjectName);
        if (!row) throw new ValidationError(`"${correction.subjectName}" is not a subject on this report card's ${correction.term === 'firstTerm' ? 'First' : 'Final'} Term`);

        if (correction.unitTest1Score !== undefined) {
          if (correction.unitTest1Score > row.unitTestMaxMarks) {
            throw new ValidationError(`${correction.subjectName}: Unit Test 1 score cannot exceed maximum (${row.unitTestMaxMarks})`);
          }
          row.unitTest1Score = correction.unitTest1Score;
        }
        if (correction.unitTest2Score !== undefined) {
          if (correction.unitTest2Score > row.unitTestMaxMarks) {
            throw new ValidationError(`${correction.subjectName}: Unit Test 2 score cannot exceed maximum (${row.unitTestMaxMarks})`);
          }
          row.unitTest2Score = correction.unitTest2Score;
        }
        if (correction.mainExamScore !== undefined) {
          if (correction.mainExamScore > row.mainExamMaxMarks) {
            throw new ValidationError(`${correction.subjectName}: main exam score cannot exceed maximum (${row.mainExamMaxMarks})`);
          }
          row.mainExamScore = correction.mainExamScore;
        }
        if (correction.grade !== undefined) row.grade = correction.grade;
        if (correction.evaluationType !== undefined) row.evaluationType = correction.evaluationType;
        // From here on, a regenerate leaves this row exactly as corrected instead of
        // overwriting it from Marks — that's the whole point of correcting it by hand.
        row.manuallyCorrected = true;
      }
      card.markModified('firstTerm');
      card.markModified('finalTerm');

      recomputeTermBlockTotals(card.firstTerm);
      recomputeTermBlockTotals(card.finalTerm);

      card.grandTotalObtained = card.firstTerm.termTotalObtained + card.finalTerm.termTotalObtained;
      card.grandTotalMax = card.firstTerm.termTotalMax + card.finalTerm.termTotalMax;
      card.grandAveragePercent = card.grandTotalMax > 0
        ? Math.round((card.grandTotalObtained / card.grandTotalMax) * 10000) / 100
        : 0;

      const template = await reportCardTemplateRepository.findById(card.templateId, ctx.schoolId);
      if (template) {
        const hasFinalTermData = card.finalTerm.termTotalMax > 0;
        card.summary.promotionStatus = derivePromotionStatus(
          hasFinalTermData, card.grandAveragePercent, template, subjectCombinedPercents(card.firstTerm, card.finalTerm),
        );

        const { averages, classSize } = await computeClassStats(ctx.schoolId, template, card.class, card.section);
        card.summary.rank = card.grandTotalMax > 0
          ? averages.filter((a) => a > card.grandAveragePercent).length + 1
          : card.summary.rank;
        card.summary.classSize = classSize;

        // A mark correction changes the same percentages the skill/overall grades are
        // derived from — keep them in step rather than only refreshing on full regenerate.
        card.overallGrade = card.grandTotalMax > 0 ? gradeForPercent(template.gradingKey, card.grandAveragePercent) : undefined;
        card.skills = reconcileSkills(
          template,
          card.firstTerm.termTotalMax > 0 ? card.firstTerm.termPercentage : NaN,
          card.finalTerm.termTotalMax > 0 ? card.finalTerm.termPercentage : NaN,
        );
      }

      // Shrink the "Review before publishing" list to match what's actually still
      // missing after this correction — otherwise it stays frozen at whatever it
      // was when the card was first generated, even once every score is filled in.
      const nonSubjectWarnings = card.warnings.filter((w) => !SUBJECT_WARNING_PATTERN.test(w));
      card.warnings = [
        ...nonSubjectWarnings,
        ...deriveSubjectRowWarnings(card.firstTerm, 'First Term'),
        ...deriveSubjectRowWarnings(card.finalTerm, 'Final Term'),
      ];
      card.markModified('warnings');
    }

    if (data.attendance) {
      const block = data.attendance.term === 'firstTerm' ? card.firstTerm : card.finalTerm;
      const a = block.attendance;
      if (data.attendance.workingDays !== undefined) a.workingDays = data.attendance.workingDays;
      if (data.attendance.present !== undefined) a.present = data.attendance.present;
      if (data.attendance.absent !== undefined) a.absent = data.attendance.absent;
      if (data.attendance.late !== undefined) a.late = data.attendance.late;
      if (data.attendance.halfDay !== undefined) a.halfDay = data.attendance.halfDay;
      if (data.attendance.leaveApproved !== undefined) a.leaveApproved = data.attendance.leaveApproved;
      // Same formula and precision as attendance.repository.ts's getSummary
      // (which is what auto-fills this block originally), so a manually
      // corrected count still produces a consistent percentage.
      a.percent = a.workingDays > 0 ? Math.round(((a.present + a.late + a.halfDay) / a.workingDays) * 100) : 0;
      // From here on, a regenerate leaves this term's attendance exactly as corrected
      // instead of recomputing it from the Attendance module.
      a.manuallyCorrected = true;
      card.markModified(data.attendance.term);
    }

    if (data.behaviourRemark !== undefined) card.behaviourRemark = data.behaviourRemark === '' ? undefined : data.behaviourRemark;
    if (data.teacherRemark !== undefined) card.teacherRemark = data.teacherRemark;
    if (data.principalRemark !== undefined) card.principalRemark = data.principalRemark;
    if (data.parentFeedback !== undefined) card.parentFeedback = data.parentFeedback;

    await card.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action: 'term_report_card.updated', resource: 'term_report_card',
      resourceId: id, details: { changed: Object.keys(data) }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return card;
  },

  async updateSkills(id: string, rawInput: unknown, ctx: AuthContext): Promise<ITermReportCard> {
    const { skills } = updateTermReportCardSkillsSchema.parse(rawInput);
    const card = await termReportCardRepository.findById(id, ctx.schoolId);
    if (!card) throw new NotFoundError('Term report card');
    assertNotPublished(card);

    const template = await reportCardTemplateRepository.findById(card.templateId, ctx.schoolId);
    const validLabels = new Set((template?.gradingKey ?? []).map((g) => g.label));

    for (const update of skills) {
      const entry = card.skills.find((s) => s.rowId === update.rowId);
      if (!entry) continue;
      if (update.firstTermGrade !== undefined) {
        if (validLabels.size > 0 && !validLabels.has(update.firstTermGrade)) {
          throw new ValidationError(`"${update.firstTermGrade}" is not a valid grade for this template's grading key`);
        }
        entry.firstTermGrade = update.firstTermGrade as SkillGrade;
      }
      if (update.finalTermGrade !== undefined) {
        if (validLabels.size > 0 && !validLabels.has(update.finalTermGrade)) {
          throw new ValidationError(`"${update.finalTermGrade}" is not a valid grade for this template's grading key`);
        }
        entry.finalTermGrade = update.finalTermGrade as SkillGrade;
      }
    }

    await card.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action: 'term_report_card.skills_updated', resource: 'term_report_card',
      resourceId: id, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return card;
  },

  /**
   * Makes the card visible to parents. Refused while the marks it was built
   * from have changed (regenerate first), and while it still has items to
   * review unless the publisher says so explicitly with a reason. Parents
   * linked to the child are told in the app.
   */
  async publish(id: string, rawInput: unknown, ctx: AuthContext): Promise<ITermReportCard> {
    const input = publishTermReportCardSchema.parse(rawInput ?? {});
    const card = await termReportCardRepository.findById(id, ctx.schoolId);
    if (!card) throw new NotFoundError('Term report card');
    if (card.status === 'published') return card;
    assertPublishable(card, input);

    card.status = 'published';
    card.publishedAt = new Date();
    card.publishedByName = ctx.displayName;
    card.publishOverrideReason = card.warnings.length ? input.reason : undefined;
    await card.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action: 'term_report_card.published', resource: 'term_report_card',
      resourceId: id, details: { warnings: card.warnings.length, overrideReason: card.publishOverrideReason }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    void notifyParentsOfPublish(card, ctx);
    return card;
  },

  /** Takes a published card back to draft so it can be corrected; audited with the reason. */
  async reopen(id: string, rawInput: unknown, ctx: AuthContext): Promise<ITermReportCard> {
    const { reason } = reopenTermReportCardSchema.parse(rawInput);
    const card = await termReportCardRepository.findById(id, ctx.schoolId);
    if (!card) throw new NotFoundError('Term report card');
    if (card.status !== 'published') throw new ValidationError('This card is not published');
    card.status = 'draft';
    await card.save();

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName, action: 'term_report_card.reopened', resource: 'term_report_card',
      resourceId: id, details: { reason, publishedAt: card.publishedAt }, ip: ctx.ip, schoolId: ctx.schoolId,
    });
    return card;
  },

  /** Class roster for the "pick a student" screen — flags whether each
   *  student already has a card and how many source-data warnings it carries. */
  async getRoster(rawQuery: unknown, ctx: AuthContext): Promise<{
    template: IReportCardTemplate;
    rows: { studentId: string; fullName: string; rollNumber?: string; photoUrl?: string; hasReportCard: boolean; warningsCount: number; status?: 'draft' | 'published'; isStale?: boolean }[];
  }> {
    const query = rosterQuerySchema.parse(rawQuery);

    const students = await Student.find({ schoolId: ctx.schoolId, class: query.class, section: query.section, admissionStatus: 'active', isDeleted: false })
      .select('_id fullName rollNumber photoUrl')
      .sort({ rollNumber: 1, fullName: 1 })
      .lean<{ _id: unknown; fullName: string; rollNumber?: string; photoUrl?: string }[]>();

    if (students.length === 0) {
      const template = await reportCardTemplateRepository.findByClassYear(ctx.schoolId, query.class, query.academicYear);
      if (!template) throw new NotFoundError('Report card template');
      return { template, rows: [] };
    }

    const template = await reportCardTemplateRepository.findByClassYear(ctx.schoolId, query.class, query.academicYear);
    if (!template) throw new NotFoundError('Report card template');

    const existingCards = await termReportCardRepository.findByClassYear(ctx.schoolId, query.class, query.section, query.academicYear);
    const cardByStudent = new Map(existingCards.map((c) => [c.studentId, c]));

    const rows = students.map((s) => {
      const studentId = String(s._id);
      const card = cardByStudent.get(studentId);
      return {
        studentId,
        fullName: s.fullName,
        rollNumber: s.rollNumber,
        photoUrl: s.photoUrl,
        hasReportCard: !!card,
        warningsCount: card?.warnings.length ?? 0,
        status: card?.status,
        isStale: card?.isStale ?? false,
      };
    });

    return { template, rows };
  },
};
