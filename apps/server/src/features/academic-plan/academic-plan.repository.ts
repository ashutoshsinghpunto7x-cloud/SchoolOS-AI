import { AcademicPlan, IAcademicPlan, IAcademicPlanDay, IAcademicPlanHistoryEntry } from './academic-plan.model';

export interface UpsertPlanData {
  schoolId: string;
  academicYearId: string;
  teacherId: string;
  class: string;
  section?: string;
  subject: string;
  days: IAcademicPlanDay[];
  chapterIds?: string[];
  /** Version the caller based its calculation on; the write is refused if the plan has moved on. */
  expectedVersion?: number;
  historyEntry: IAcademicPlanHistoryEntry;
  /** True when the caller is the class's teacher (re)claiming the plan; false for a principal/admin acting on it. */
  assignTeacher: boolean;
}

export const academicPlanRepository = {
  /** Regenerating bumps `version` and appends to `history` instead of a bare
   *  overwrite — see IAcademicPlan's versioning note. */
  async upsert(data: UpsertPlanData): Promise<IAcademicPlan | null> {
    // The plan is keyed by class + section + subject + year - never by teacher -
    // so a regenerate by a new teacher updates the same plan instead of forking it.
    const scope = {
      schoolId: data.schoolId,
      class: data.class,
      section: data.section,
      subject: data.subject,
      academicYearId: data.academicYearId,
    };
    const existing = await AcademicPlan.findOne(scope);

    // Optimistic guard: if anyone ticked, edited or regenerated since the caller
    // read the plan, write nothing and let the caller retry on fresh data.
    if (data.expectedVersion !== undefined && (existing?.version ?? 0) !== data.expectedVersion) return null;

    const nextVersion = (existing?.version ?? 0) + 1;
    const historyEntry = { ...data.historyEntry, version: nextVersion };
    const update = {
      $set: {
        days: data.days, version: nextVersion, generatedFrom: 'engine' as const,
        ...(data.chapterIds ? { chapterIds: data.chapterIds } : {}),
        // A teacher regenerating becomes the assigned teacher; a principal doing it must not displace the real one.
        ...(data.assignTeacher ? { teacherId: data.teacherId } : {}),
      },
      ...(data.assignTeacher ? {} : { $setOnInsert: { teacherId: data.teacherId } }),
      $push: { history: historyEntry },
    };

    try {
      if (existing) {
        // Matching on the version we read makes the check-and-write atomic.
        return await AcademicPlan.findOneAndUpdate({ ...scope, version: existing.version }, update, { new: true });
      }
      return await AcademicPlan.findOneAndUpdate(scope, update, { new: true, upsert: true, setDefaultsOnInsert: true });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) return null; // lost a creation race - caller retries
      throw err;
    }
  },

  async findById(id: string, schoolId: string): Promise<IAcademicPlan | null> {
    return AcademicPlan.findOne({ _id: id, schoolId }).lean<IAcademicPlan>();
  },

  /** The class's plan — whoever created it. Newest first so the current year wins. */
  async findOne(schoolId: string, cls: string, section: string | undefined, subject: string): Promise<IAcademicPlan | null> {
    return AcademicPlan.findOne({ schoolId, class: cls, section, subject })
      .sort({ createdAt: -1 })
      .lean<IAcademicPlan>();
  },

  async findByFilter(filter: Record<string, unknown>): Promise<IAcademicPlan[]> {
    return AcademicPlan.find(filter).sort({ class: 1, subject: 1 }).lean<IAcademicPlan[]>();
  },

  /** Just what the principal overview counts — skips lesson text and the ever-growing history. */
  async findSummaries(schoolId: string): Promise<IAcademicPlan[]> {
    return AcademicPlan.find({ schoolId })
      .select('teacherId class section subject days.date days.status days.blockType')
      .sort({ class: 1, subject: 1 })
      .lean<IAcademicPlan[]>();
  },

  /** Every plan across every school — feeds the nightly PlanAlert detection
   *  job (plan-alert.job.ts), which groups results by schoolId itself. Same
   *  "no pagination, whole collection" trade-off Teacher Planner v2's
   *  reminder job makes at plannerRepository.findAllActive. */
  async findAll(): Promise<IAcademicPlan[]> {
    return AcademicPlan.find({}).lean<IAcademicPlan[]>();
  },

  /** Distinct teachers who have at least one plan in this school — used by
   *  the 'no_plan' detector to skip teachers who already have something. */
  async findTeacherIdsWithPlans(schoolId: string): Promise<Set<string>> {
    const ids = await AcademicPlan.distinct('teacherId', { schoolId });
    return new Set(ids as string[]);
  },

  async setDayStatus(
    id: string,
    schoolId: string,
    dateKey: string,
    update: Partial<IAcademicPlanDay>,
    historyEntry: IAcademicPlanHistoryEntry,
  ): Promise<IAcademicPlan | null> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return null;

    const day = plan.days.find((d) => d.date.toISOString().slice(0, 10) === dateKey);
    if (!day) return null;
    Object.assign(day, update);

    plan.version += 1;
    plan.history.push({ ...historyEntry, version: plan.version });
    await plan.save();
    return plan.toObject();
  },

  async setDaysStatus(
    id: string,
    schoolId: string,
    dateKeys: Set<string>,
    status: IAcademicPlanDay['status'],
    historyEntry: IAcademicPlanHistoryEntry,
  ): Promise<IAcademicPlan | null> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return null;

    const matched = plan.days.filter((d) => d.blockType !== 'buffer' && dateKeys.has(d.date.toISOString().slice(0, 10)));
    if (matched.length === 0) return null;
    for (const day of matched) day.status = status;

    plan.version += 1;
    plan.history.push({ ...historyEntry, version: plan.version });
    await plan.save();
    return plan.toObject();
  },

  /** Appends a carried-forward day (from unfinished work) without touching
   *  any existing day — used by the carry-forward flow in
   *  academic-plan.service.ts. */
  async appendDay(id: string, schoolId: string, day: IAcademicPlanDay): Promise<IAcademicPlan | null> {
    return AcademicPlan.findOneAndUpdate(
      { _id: id, schoolId },
      { $push: { days: day } },
      { new: true },
    ).lean<IAcademicPlan>();
  },

  /** Marks one day carried-forward and appends its replacement in one save. */
  async markCarriedAndAppend(id: string, schoolId: string, dateKey: string, replacement: IAcademicPlanDay): Promise<void> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return;
    const day = plan.days.find((d) => d.date.toISOString().slice(0, 10) === dateKey);
    if (!day || day.status !== 'pending') return;
    day.status = 'carried_forward';
    plan.days.push(replacement);
    await plan.save();
  },

  /** Appends a teacher-made day and records it in history. */
  async addManualDay(id: string, schoolId: string, day: IAcademicPlanDay, historyEntry: IAcademicPlanHistoryEntry): Promise<IAcademicPlan | null> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return null;
    plan.days.push(day);
    plan.version += 1;
    plan.history.push({ ...historyEntry, version: plan.version });
    await plan.save();
    return plan.toObject();
  },

  /** Teacher hand-edits one day's content (chapter/topic/blockType). Marks
   *  it manuallyEdited so a later Regenerate leaves it alone — same shape
   *  as setDayStatus. */
  async editDay(
    id: string,
    schoolId: string,
    dateKey: string,
    patch: Partial<IAcademicPlanDay>,
    historyEntry: IAcademicPlanHistoryEntry,
  ): Promise<IAcademicPlan | null> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return null;

    const day = plan.days.find((d) => d.date.toISOString().slice(0, 10) === dateKey);
    if (!day) return null;
    Object.assign(day, patch, { manuallyEdited: true });

    plan.version += 1;
    plan.history.push({ ...historyEntry, version: plan.version });
    await plan.save();
    return plan.toObject();
  },

  /** Replaces/inserts the monthly-planner row for (monthKey, chapterName). Not a content edit
   *  of the engine's schedule, so it neither bumps `version` nor locks any day. */
  async setMonthlyRow(
    id: string, schoolId: string,
    row: { monthKey: string; chapterName: string; teachingMethod?: string; teachingAid?: string; classWork?: string; homeWork?: string },
  ): Promise<IAcademicPlan | null> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return null;
    const idx = plan.monthlyRows.findIndex((r) => r.monthKey === row.monthKey && r.chapterName === row.chapterName);
    if (idx >= 0) Object.assign(plan.monthlyRows[idx], row);
    else plan.monthlyRows.push(row);
    await plan.save();
    return plan.toObject();
  },

  /** Swaps the teaching content (not date/status) between two days — the
   *  drag-and-drop reorder. Both ends are marked manuallyEdited so
   *  Regenerate preserves them. */
  async swapDays(
    id: string,
    schoolId: string,
    dateAKey: string,
    dateBKey: string,
    historyEntry: IAcademicPlanHistoryEntry,
  ): Promise<IAcademicPlan | null> {
    const plan = await AcademicPlan.findOne({ _id: id, schoolId });
    if (!plan) return null;

    const dayA = plan.days.find((d) => d.date.toISOString().slice(0, 10) === dateAKey);
    const dayB = plan.days.find((d) => d.date.toISOString().slice(0, 10) === dateBKey);
    if (!dayA || !dayB) return null;

    const snapshotA = {
      blockType: dayA.blockType, chapterId: dayA.chapterId, chapterName: dayA.chapterName,
      topicTitle: dayA.topicTitle, examId: dayA.examId, examName: dayA.examName,
      classWork: dayA.classWork, homeWork: dayA.homeWork, teachingAid: dayA.teachingAid, remarks: dayA.remarks,
    };
    const snapshotB = {
      blockType: dayB.blockType, chapterId: dayB.chapterId, chapterName: dayB.chapterName,
      topicTitle: dayB.topicTitle, examId: dayB.examId, examName: dayB.examName,
      classWork: dayB.classWork, homeWork: dayB.homeWork, teachingAid: dayB.teachingAid, remarks: dayB.remarks,
    };
    Object.assign(dayA, snapshotB, { manuallyEdited: true });
    Object.assign(dayB, snapshotA, { manuallyEdited: true });

    plan.version += 1;
    plan.history.push({ ...historyEntry, version: plan.version });
    await plan.save();
    return plan.toObject();
  },
};
