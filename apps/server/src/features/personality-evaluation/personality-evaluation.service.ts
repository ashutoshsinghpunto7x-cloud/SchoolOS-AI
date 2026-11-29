import { z } from 'zod';
import {
  personalityCycleKeyForDate,
  personalityCycleLabel,
  personalityQuestionsForCycle,
  type PersonalityClassBundle,
  type ParentPersonalityBundle,
} from '@schoolos/types';
import { PersonalityEvaluation, IPersonalityEvaluation } from './personality-evaluation.model';
import { studentRepository } from '../students/student.repository';
import { classTeacherRepository } from '../classes/class-teacher.repository';
import { User } from '../users/user.model';
import { Teacher } from '../teachers/teacher.model';
import { auditService } from '../audit/audit.service';
import { AuthContext } from '../../lib/auth-context';
import { ForbiddenError, NotFoundError, ValidationError } from '../../middlewares/errorHandler';

const saveSchema = z.object({
  scores: z.array(z.object({ questionId: z.string().min(1), score: z.number().int().min(1).max(10) })).max(20),
  note: z.string().max(1000).optional(),
  submit: z.boolean(),
});

async function resolveTeacherId(ctx: AuthContext): Promise<string> {
  const user = (await User.findById(ctx.userId).select('email').lean()) as { email?: string } | null;
  if (!user?.email) throw new ForbiddenError('Your account has no email — cannot verify class assignment');
  const teacher = (await Teacher.findOne({ schoolId: ctx.schoolId, email: user.email, isDeleted: false })
    .select('_id').lean()) as { _id: unknown } | null;
  if (!teacher) throw new ForbiddenError('Teacher profile not found');
  return String(teacher._id);
}

/** Personality is a holistic judgement, so only the class teacher (or leadership) may rate. */
async function assertCanEvaluate(ctx: AuthContext, cls: string, section: string): Promise<void> {
  if (ctx.role !== 'teacher') return;
  const teacherId = await resolveTeacherId(ctx);
  const a = await classTeacherRepository.findOne(ctx.schoolId, cls, section);
  if (!a || a.teacherId !== teacherId) {
    throw new ForbiddenError('Only the class teacher can evaluate personality for this class');
  }
}

const toDto = (e: IPersonalityEvaluation) => ({
  _id: String(e._id),
  studentId: e.studentId,
  class: e.class,
  section: e.section,
  cycleKey: e.cycleKey,
  scores: e.scores,
  note: e.note,
  status: e.status,
  evaluatedByName: e.evaluatedByName,
  submittedAt: e.submittedAt ? new Date(e.submittedAt).toISOString() : undefined,
  updatedAt: new Date(e.updatedAt).toISOString(),
});

export const personalityEvaluationService = {
  async getClass(cls: string, section: string, ctx: AuthContext): Promise<PersonalityClassBundle> {
    await assertCanEvaluate(ctx, cls, section);
    const cycleKey = personalityCycleKeyForDate();
    const [{ students }, evals] = await Promise.all([
      studentRepository.findAll(ctx.schoolId, { class: cls, section, status: 'active', limit: 500 }),
      PersonalityEvaluation.find({ schoolId: ctx.schoolId, class: cls, section, cycleKey, isDeleted: false }).lean<IPersonalityEvaluation[]>(),
    ]);
    const byStudent = new Map(evals.map((e) => [e.studentId, e]));
    return {
      cycleKey,
      cycleLabel: personalityCycleLabel(cycleKey, true),
      roster: students.map((s) => {
        const ev = byStudent.get(String(s._id));
        return {
          studentId: String(s._id),
          fullName: s.fullName,
          rollNumber: s.rollNumber,
          photoUrl: s.photoUrl,
          evaluation: ev ? toDto(ev) : null,
        };
      }),
    };
  },

  /** Every cycle of a student (newest first) — drives "last time" markers and the History tab. */
  async getStudentHistory(studentId: string, ctx: AuthContext) {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);
    const evals = await PersonalityEvaluation.find({ schoolId: ctx.schoolId, studentId, isDeleted: false })
      .sort({ cycleKey: -1 }).lean<IPersonalityEvaluation[]>();
    return evals.map(toDto);
  },

  async save(studentId: string, rawInput: unknown, ctx: AuthContext) {
    const data = saveSchema.parse(rawInput);
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);

    const cycleKey = personalityCycleKeyForDate();
    const valid = new Set(personalityQuestionsForCycle(cycleKey).map((q) => q.id));
    const scores = data.scores.filter((s) => valid.has(s.questionId));
    if (new Set(scores.map((s) => s.questionId)).size !== scores.length) throw new ValidationError('Duplicate question scores');
    if (data.submit && scores.length < valid.size) {
      throw new ValidationError(`Rate all ${valid.size} questions before submitting`);
    }

    const doc = await PersonalityEvaluation.findOneAndUpdate(
      { schoolId: ctx.schoolId, studentId, cycleKey },
      {
        $set: {
          class: student.class,
          section: student.section,
          scores,
          note: data.note ?? '',
          status: data.submit ? 'submitted' : 'draft',
          evaluatedById: ctx.userId,
          evaluatedByName: ctx.displayName,
          isDeleted: false,
          ...(data.submit ? { submittedAt: new Date() } : {}),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean<IPersonalityEvaluation>();

    if (data.submit) {
      auditService.log({
        userId: ctx.userId, userDisplayName: ctx.displayName,
        action: 'personality.submitted', resource: 'personality_evaluation', resourceId: String(doc!._id),
        details: { studentId, cycleKey }, ip: ctx.ip, schoolId: ctx.schoolId,
      });
    }
    return toDto(doc!);
  },

  /** Parent view: submitted cycles only, teacher's private note stripped. Caller must have verified ownership. */
  async getForParent(childId: string, schoolId: string): Promise<ParentPersonalityBundle> {
    const evals = await PersonalityEvaluation.find({ schoolId, studentId: childId, status: 'submitted', isDeleted: false })
      .sort({ cycleKey: -1 }).limit(12).lean<IPersonalityEvaluation[]>();
    return {
      childId,
      cycles: evals.map((e) => ({
        cycleKey: e.cycleKey,
        scores: e.scores,
        submittedAt: e.submittedAt ? new Date(e.submittedAt).toISOString() : undefined,
      })),
    };
  },
};
