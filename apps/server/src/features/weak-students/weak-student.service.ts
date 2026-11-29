import { z } from 'zod';
import { AuthContext } from '../../lib/auth-context';
import { classNameKey, classNameVariants } from '../../lib/class-name';
import { ForbiddenError, NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { Student } from '../students/student.model';
import { Marks } from '../marks/marks.model';
import { academicYearService } from '../academic-year/academic-year.service';
import { assertTeacherCanManagePlan } from '../academic-plan/academic-plan.service';
import { WeakStudentFlag, WeakStudentConfig, DEFAULT_WEAK_CUTOFF_PERCENT, IWeakStudentFlag } from './weak-student.model';
import { averagePercentages, buildSuggestions, groupWeakByStudent, RosterStudent } from './weak-student.util';

export const targetSchema = z.object({
  class:   z.string().min(1),
  section: z.string().min(1),
  subject: z.string().min(1),
});
export const setStatusSchema = targetSchema.extend({
  studentId: z.string().min(1),
  status:    z.enum(['weak', 'not_weak']),
});
export const setCutoffSchema = z.object({ cutoffPercent: z.number().int().min(5).max(90) });

type Target = z.infer<typeof targetSchema>;

/** Only marks that are final enough to judge a child by — never drafts. */
const FINAL_MARK_STATES = ['approved', 'published', 'locked'];

async function getCutoff(schoolId: string): Promise<number> {
  const cfg = await WeakStudentConfig.findOne({ schoolId }).lean<{ cutoffPercent: number }>();
  return cfg?.cutoffPercent ?? DEFAULT_WEAK_CUTOFF_PERCENT;
}

/** A teacher may only touch classes/subjects the timetable gives them; the principal/admin may touch any. */
async function assertCanAccess(ctx: AuthContext, t: Target): Promise<void> {
  if (ctx.role === 'teacher') await assertTeacherCanManagePlan(ctx, t.class, t.subject);
}

async function loadRoster(schoolId: string, t: Target): Promise<RosterStudent[]> {
  const students = await Student.find({
    schoolId, isDeleted: false, section: t.section,
    class: { $in: classNameVariants(t.class) },
    admissionStatus: { $in: ['active', 'enrolled'] },
  }).select('fullName rollNumber rosterOrder').sort({ rosterOrder: 1, fullName: 1 }).lean() as unknown as
    { _id: unknown; fullName: string; rollNumber?: string }[];
  return students.map((s) => ({ studentId: String(s._id), name: s.fullName, rollNumber: s.rollNumber }));
}

export const weakStudentService = {
  /** GET — the class's weak list, plus suggestions the teacher has not reviewed yet. */
  async getView(query: Target, ctx: AuthContext) {
    await assertCanAccess(ctx, query);
    const academicYear = await academicYearService.getOrSeedCurrent(ctx);
    const yearId = String(academicYear._id);
    const classKey = classNameKey(query.class);

    const [roster, flags, cutoffPercent] = await Promise.all([
      loadRoster(ctx.schoolId, query),
      WeakStudentFlag.find({ schoolId: ctx.schoolId, academicYearId: yearId, class: classKey, section: query.section, subject: query.subject })
        .lean<IWeakStudentFlag[]>(),
      getCutoff(ctx.schoolId),
    ]);

    const rosterIds = roster.map((s) => s.studentId);
    const marks = rosterIds.length === 0 ? [] : await Marks.find({
      schoolId: ctx.schoolId, isDeleted: false, studentId: { $in: rosterIds },
      workflowStatus: { $in: FINAL_MARK_STATES },
      createdAt: { $gte: academicYear.startDate },
      // exact subject, or one of its skills stored as "Subject - Skill"
      $or: [{ subjectName: query.subject }, { subjectName: { $regex: `^${query.subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} - ` } }],
    }).select('studentId percentage result').lean<{ studentId: string; percentage?: number; result?: string }[]>();

    const averages = averagePercentages(marks);
    const reviewed = new Set(flags.map((f) => f.studentId));
    const byId = new Map(roster.map((s) => [s.studentId, s]));

    const weak = flags
      .filter((f) => f.status === 'weak' && byId.has(f.studentId)) // a student who left the class drops off
      .map((f) => ({
        studentId: f.studentId, name: byId.get(f.studentId)!.name, rollNumber: byId.get(f.studentId)!.rollNumber,
        currentPercent: averages.get(f.studentId)?.percent ?? null, percentAtFlag: f.percentAtFlag ?? null,
        markedBy: f.history[f.history.length - 1]?.byName, markedAt: f.history[f.history.length - 1]?.at,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      cutoffPercent,
      rosterSize: roster.length,
      weak,
      suggestions: buildSuggestions(roster, averages, cutoffPercent, reviewed),
    };
  },

  /** PUT — mark a student weak / not weak. Idempotent; every change is kept in history. */
  async setStatus(data: z.infer<typeof setStatusSchema>, ctx: AuthContext) {
    await assertCanAccess(ctx, data);
    const academicYear = await academicYearService.getOrSeedCurrent(ctx);
    const roster = await loadRoster(ctx.schoolId, data);
    const student = roster.find((s) => s.studentId === data.studentId);
    if (!student) throw new NotFoundError('Student in this class');

    let percentAtFlag: number | undefined;
    if (data.status === 'weak') {
      const marks = await Marks.find({
        schoolId: ctx.schoolId, isDeleted: false, studentId: data.studentId, workflowStatus: { $in: FINAL_MARK_STATES },
        createdAt: { $gte: academicYear.startDate }, subjectName: data.subject,
      }).select('studentId percentage result').lean<{ studentId: string; percentage?: number; result?: string }[]>();
      percentAtFlag = averagePercentages(marks).get(data.studentId)?.percent;
    }

    const saved = await WeakStudentFlag.findOneAndUpdate(
      {
        schoolId: ctx.schoolId, academicYearId: String(academicYear._id),
        class: classNameKey(data.class), section: data.section, subject: data.subject, studentId: data.studentId,
      },
      {
        $set: { status: data.status, studentName: student.name, ...(percentAtFlag !== undefined ? { percentAtFlag } : {}) },
        $push: { history: { status: data.status, by: ctx.userId, byName: ctx.displayName, at: new Date() } },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    return { studentId: saved.studentId, status: saved.status };
  },

  /** GET /overview — every student currently on any teacher's weak list, school-wide (principal/admin/coordinator; enforced by the route). */
  async getOverview(ctx: AuthContext) {
    const academicYear = await academicYearService.getOrSeedCurrent(ctx);
    const flags = await WeakStudentFlag.find({ schoolId: ctx.schoolId, academicYearId: String(academicYear._id), status: 'weak' })
      .lean<IWeakStudentFlag[]>();
    const ids = [...new Set(flags.map((f) => f.studentId))];
    const students = ids.length === 0 ? [] : await Student.find({
      _id: { $in: ids }, schoolId: ctx.schoolId, isDeleted: false, admissionStatus: { $in: ['active', 'enrolled'] },
    }).select('fullName class section rollNumber').lean() as unknown as
      { _id: unknown; fullName: string; class: string; section: string; rollNumber?: string }[];

    const rows = groupWeakByStudent(
      flags.map((f) => {
        const last = f.history[f.history.length - 1];
        return { studentId: f.studentId, class: f.class, section: f.section, subject: f.subject, markedByName: last?.byName, markedAt: last?.at, percentAtFlag: f.percentAtFlag };
      }),
      students.map((s) => ({ studentId: String(s._id), name: s.fullName, class: s.class, section: s.section, rollNumber: s.rollNumber })),
      classNameKey,
    );
    return {
      cutoffPercent: await getCutoff(ctx.schoolId),
      totalStudents: rows.length,
      totalFlags: rows.reduce((n, r) => n + r.subjects.length, 0),
      students: rows,
    };
  },

  async getCutoff(ctx: AuthContext) {
    return { cutoffPercent: await getCutoff(ctx.schoolId) };
  },

  /** PUT cutoff — principal/admin only (enforced by the route). */
  async setCutoff(data: z.infer<typeof setCutoffSchema>, ctx: AuthContext) {
    if (ctx.role !== 'principal' && ctx.role !== 'admin') throw new ForbiddenError('Only the principal can change the cutoff');
    if (!Number.isInteger(data.cutoffPercent)) throw new ValidationError('Cutoff must be a whole number');
    await WeakStudentConfig.findOneAndUpdate(
      { schoolId: ctx.schoolId },
      { $set: { cutoffPercent: data.cutoffPercent, setBy: ctx.userId, setByName: ctx.displayName } },
      { upsert: true, setDefaultsOnInsert: true },
    );
    return { cutoffPercent: data.cutoffPercent };
  },
};
