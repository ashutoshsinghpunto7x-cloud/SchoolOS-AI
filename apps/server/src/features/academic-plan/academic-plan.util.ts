import { eventRepository } from '../events/event.repository';
import { timetableRepository } from '../timetable/timetable.repository';
import { classNameKey } from '../../lib/class-name';
import { IAcademicYear } from '../academic-year/academic-year.model';
import { ISyllabusChapter } from '../question-bank/chapter.model';
import { IExam } from '../exams/exam.model';

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The school-calendar date (IST) a stored plan day falls on. Plan days are
 *  saved at midnight of whichever machine generated them (00:00Z, or 18:30Z the
 *  evening before), and both land on the right date once shifted to IST. */
export function schoolDateKey(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export type DateKeyRange = [from: string, to: string];

/** Today, the Monday-Sunday week and the calendar month around `now`, as date keys. */
export function periodRanges(now: Date): Record<'today' | 'week' | 'month', DateKeyRange> {
  const today = schoolDateKey(now);
  const base = new Date(`${today}T00:00:00Z`);
  const shift = (days: number) => new Date(base.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  const sinceMonday = (base.getUTCDay() + 6) % 7;
  const monthEnd = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0));
  return {
    today: [today, today],
    week: [shift(-sinceMonday), shift(6 - sinceMonday)],
    month: [`${today.slice(0, 7)}-01`, monthEnd.toISOString().slice(0, 10)],
  };
}

/** Ticked / total lessons (anything but a free slot) inside a date-key range. */
export function countDone(
  days: { date: Date; blockType: string; status: string }[],
  [from, to]: DateKeyRange,
): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const d of days) {
    if (d.blockType === 'buffer') continue;
    const key = schoolDateKey(new Date(d.date));
    if (key < from || key > to) continue;
    total += 1;
    if (d.status === 'completed') done += 1;
  }
  return { done, total };
}

async function loadHolidayDates(schoolId: string, start: Date, end: Date): Promise<Set<string>> {
  const { events } = await eventRepository.findAll(schoolId, {
    eventType: 'holiday',
    startFrom: start.toISOString(),
    startTo: end.toISOString(),
    limit: 500,
  });
  const dates = new Set<string>();
  for (const ev of events) {
    const cur = new Date(ev.startDate);
    const last = new Date(ev.endDate);
    let guard = 0;
    while (cur <= last && guard < 60) {
      dates.add(isoDate(cur));
      cur.setDate(cur.getDate() + 1);
      guard += 1;
    }
  }
  return dates;
}

/** Weekdays (1=Mon..6=Sat, matching Timetable.entries[].dayOfWeek) on which
 *  the class/section actually has a period for this subject — real capacity,
 *  not an assumed uniform week (the gap Teacher Planner v2 had). Falls back
 *  to every non-weekly-off weekday, with a warning, when no timetable is
 *  found — so the engine still works for a school that hasn't built its
 *  timetable yet. */
async function loadSubjectWeekdays(
  schoolId: string,
  cls: string,
  section: string | undefined,
  subject: string,
  weeklyOffDays: number[],
  warnings: string[],
): Promise<Set<number>> {
  const allWeekdays = [0, 1, 2, 3, 4, 5, 6].filter((d) => !weeklyOffDays.includes(d));

  if (!section) {
    warnings.push('No section given — assuming every non-off weekday has a period for this subject.');
    return new Set(allWeekdays);
  }

  const timetable = await timetableRepository.findByClassSectionAnyYear(schoolId, cls, section);
  if (!timetable) {
    warnings.push(`No timetable found for ${cls}-${section} — assuming every non-off weekday has a period for this subject.`);
    return new Set(allWeekdays);
  }

  const days = new Set(
    timetable.entries.filter((e) => e.subjectName === subject).map((e) => e.dayOfWeek),
  );
  if (days.size === 0) {
    warnings.push(`Timetable for ${cls}-${section} has no periods tagged "${subject}" — assuming every non-off weekday.`);
    return new Set(allWeekdays);
  }
  return days;
}

export interface EligibleDaysContext {
  weeklyOffDays: number[];
  holidayDates: Set<string>;
  specialOffDates: Set<string>;
  subjectWeekdays: Set<number>;
}

export async function buildEligibleDaysContext(
  schoolId: string,
  academicYear: IAcademicYear,
  cls: string,
  section: string | undefined,
  subject: string,
  warnings: string[],
): Promise<EligibleDaysContext> {
  const weeklyOffDays = academicYear.weeklyOffDays?.length ? academicYear.weeklyOffDays : [0, 6];
  const [holidayDates, subjectWeekdays] = await Promise.all([
    loadHolidayDates(schoolId, academicYear.startDate, academicYear.endDate),
    loadSubjectWeekdays(schoolId, cls, section, subject, weeklyOffDays, warnings),
  ]);

  const specialOffDates = new Set(
    (academicYear.specialDays ?? [])
      .filter((d) => d.teachingImpact === 'full_day_off')
      .map((d) => isoDate(new Date(d.date))),
  );

  return { weeklyOffDays, holidayDates, specialOffDates, subjectWeekdays };
}

export function isEligibleDay(ctx: EligibleDaysContext, date: Date): boolean {
  const key = isoDate(date);
  return (
    ctx.subjectWeekdays.has(date.getDay()) &&
    !ctx.holidayDates.has(key) &&
    !ctx.specialOffDates.has(key)
  );
}

/** Every eligible teaching day for this class/subject between start and end
 *  (inclusive), in order. */
export function listEligibleDays(ctx: EligibleDaysContext, start: Date, end: Date): Date[] {
  const days: Date[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setHours(0, 0, 0, 0);
  while (cur <= last) {
    if (isEligibleDay(ctx, cur)) days.push(new Date(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

/** First eligible day strictly after `after` that isn't already in
 *  `excludeDates` — used for carry-forward, to find the next open slot for
 *  unfinished work. Searches up to `academicYear.endDate`. */
export function nextEligibleDay(
  ctx: EligibleDaysContext,
  after: Date,
  academicYearEnd: Date,
  excludeDates: Set<string>,
): Date | null {
  const cur = new Date(after);
  cur.setHours(0, 0, 0, 0);
  cur.setDate(cur.getDate() + 1);
  const last = new Date(academicYearEnd);
  last.setHours(0, 0, 0, 0);
  while (cur <= last) {
    if (isEligibleDay(ctx, cur) && !excludeDates.has(isoDate(cur))) return new Date(cur);
    cur.setDate(cur.getDate() + 1);
  }
  return null;
}

/** True if this exam applies to the given class/subject — classesApplicable
 *  is matched via classNameKey the same way chapterRepository resolves
 *  class, since a school may store "8" in one feature and "VIII" in another
 *  (see [[project_planner_chapter_403_bug]]-style drift). */
export function examAppliesTo(exam: IExam, cls: string, subject: string): boolean {
  const clsKey = classNameKey(cls);
  return (
    exam.classesApplicable.some((c) => classNameKey(c) === clsKey) &&
    exam.subjects.includes(subject)
  );
}

export interface RevisionReservation {
  examId: string;
  examName: string;
  dates: Set<string>;
}

/** Walks backward from each dated, applicable exam's start date across
 *  eligible teaching days, reserving `revisionLeadDays` of them as revision
 *  — and also reserves the exam's own date range where it overlaps an
 *  eligible day (assessment block). This is the "Smart Revision" rule from
 *  the design doc: revision windows are a property of the exam calendar,
 *  computed, never manually scheduled. */
export function reserveExamBlocks(
  allEligibleDays: Date[],
  exams: IExam[],
  cls: string,
  subject: string,
): { revisionDates: Map<string, { examId: string; examName: string }>; assessmentDates: Map<string, { examId: string; examName: string }> } {
  const revisionDates = new Map<string, { examId: string; examName: string }>();
  const assessmentDates = new Map<string, { examId: string; examName: string }>();
  const eligibleKeys = allEligibleDays.map((d) => isoDate(d));

  for (const exam of exams) {
    if (!exam.startDate || !examAppliesTo(exam, cls, subject)) continue;
    const examId = String(exam._id);

    // Assessment block: exam's own date range, where it lands on an eligible day.
    const end = exam.endDate ?? exam.startDate;
    const cur = new Date(exam.startDate);
    while (cur <= end) {
      const key = isoDate(cur);
      if (eligibleKeys.includes(key)) assessmentDates.set(key, { examId, examName: exam.name });
      cur.setDate(cur.getDate() + 1);
    }

    // Revision block: last N eligible teaching days strictly before startDate.
    const leadDays = exam.revisionLeadDays ?? 0;
    if (leadDays <= 0) continue;
    const priorDays = allEligibleDays.filter((d) => d < exam.startDate!);
    const reserved = priorDays.slice(-leadDays);
    for (const d of reserved) {
      const key = isoDate(d);
      if (!assessmentDates.has(key)) revisionDates.set(key, { examId, examName: exam.name });
    }
  }

  return { revisionDates, assessmentDates };
}

export interface ChapterFillWarning {
  message: string;
}

export interface FilledDay {
  date: Date;
  chapterId: string;
  chapterName: string;
  topicTitle: string;
}

/** Distributes chapters across the remaining (non-revision, non-assessment)
 *  teaching days, in stored order, sized by `estimatedPeriods` when set —
 *  chapters missing an estimate split the days left after estimated
 *  chapters are placed, evenly among themselves. Reports chapters that
 *  didn't fully fit (or at all) as warnings rather than silently truncating,
 *  same spirit as Teacher Planner v2's generateDraft warnings. */
export function fillChaptersIntoDays(
  teachDays: Date[],
  chapters: ISyllabusChapter[],
  /** Periods of each chapter (by id) already taught or fixed on the calendar —
   *  on a regenerate these are subtracted so finished work is never re-planned. */
  placed: Map<string, number> = new Map(),
): { filled: FilledDay[]; warnings: string[]; shortBy: number } {
  const warnings: string[] = [];
  let shortBy = 0;
  if (chapters.length === 0) {
    if (teachDays.length > 0) warnings.push('No chapters selected — teaching days were left unassigned.');
    return { filled: [], warnings, shortBy };
  }

  const placedOf = (c: ISyllabusChapter) => placed.get(String(c._id)) ?? 0;
  // Periods still owed to chapters that have an estimate (already-taught ones subtracted).
  const estimatedRemaining = chapters.reduce((sum, c) => sum + (c.estimatedPeriods ? Math.max(0, c.estimatedPeriods - placedOf(c)) : 0), 0);
  const unestimated = chapters.filter((c) => !c.estimatedPeriods);
  const placedUnestimated = unestimated.reduce((sum, c) => sum + placedOf(c), 0);
  // Remaining days plus what unestimated chapters already used = the pool they share evenly.
  const poolForUnestimated = Math.max(0, teachDays.length - estimatedRemaining) + placedUnestimated;
  const perUnestimated = unestimated.length > 0 ? Math.max(1, Math.floor(poolForUnestimated / unestimated.length)) : 0;

  const filled: FilledDay[] = [];
  let cursor = 0;

  for (const chapter of chapters) {
    const chapterId = String(chapter._id);
    const alreadyPlaced = placed.get(chapterId) ?? 0;
    const span = Math.max(0, (chapter.estimatedPeriods ?? perUnestimated) - alreadyPlaced);
    if (span === 0) continue; // fully taught / fixed already
    const topics = chapter.topics ?? [];
    const daysLeft = teachDays.length - cursor;

    if (daysLeft <= 0) {
      warnings.push(`"${chapter.chapterName}" could not be scheduled — no teaching days left.`);
      shortBy += span;
      continue;
    }
    const actualSpan = Math.min(span, daysLeft);
    if (actualSpan < span) {
      warnings.push(`"${chapter.chapterName}" needed ${span} period(s) but only ${actualSpan} were available before the next reserved/exam window.`);
      shortBy += span - actualSpan;
    }

    for (let k = 0; k < actualSpan; k++) {
      const i = k + alreadyPlaced; // keep "Introduction" only for the chapter's true first period
      const title = i === 0
        ? `Introduction to ${chapter.chapterName}`
        : topics.length > 0
          ? `${chapter.chapterName}: ${topics[(i - 1) % topics.length]}`
          : `${chapter.chapterName} — key concepts (part ${i + 1})`;
      filled.push({ date: teachDays[cursor], chapterId, chapterName: chapter.chapterName, topicTitle: title });
      cursor += 1;
    }
  }

  if (cursor < teachDays.length) {
    warnings.push(`${teachDays.length - cursor} teaching day(s) remain unassigned — add more chapters or raise their estimated periods.`);
  }

  return { filled, warnings, shortBy };
}

/** Periods already taught or deliberately fixed, per chapter, among locked days.
 *  Completed lessons count; so do hand-placed pending ones (they stay on the
 *  calendar). Partial / carried-forward / needs-extra-class do NOT — that work
 *  isn't finished, so it is planned again rather than lost. */
export function countPlacedPeriods(
  lockedDays: { blockType: string; chapterId?: string; status: string; manuallyEdited?: boolean }[],
): Map<string, number> {
  const placed = new Map<string, number>();
  for (const d of lockedDays) {
    if (d.blockType !== 'teach' || !d.chapterId) continue;
    const counts = d.status === 'completed' || (d.status === 'pending' && d.manuallyEdited);
    if (counts) placed.set(d.chapterId, (placed.get(d.chapterId) ?? 0) + 1);
  }
  return placed;
}

/** Problem with a principal-set finish-by date (plain English), or null when valid.
 *  Values are 'YYYY-MM-DD' keys, compared as strings. */
export function validateDeadline(finishBy: string, todayKey: string, yearEndKey: string): string | null {
  if (finishBy < todayKey) return 'The finish-by date is in the past.';
  if (finishBy > yearEndKey) return 'The finish-by date is after the academic year ends.';
  return null;
}
