import { z } from 'zod';
import {
  TEACHER_FEEDBACK_OPTIONS,
  TEACHER_FEEDBACK_QUESTIONS,
  type SubmitTeacherFeedbackPayload,
  type TeacherFeedbackStatus,
  type TeacherFeedbackSummary,
} from '@schoolos/types';
import { TeacherFeedback, ITeacherFeedback } from './teacher-feedback.model';
import { User } from '../users/user.model';
import { studentRepository } from '../students/student.repository';
import { AuthContext } from '../../lib/auth-context';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../middlewares/errorHandler';

const submitSchema = z.object({
  childId: z.string().min(1),
  answers: z.array(z.object({ questionId: z.string().min(1), value: z.string().min(1) })).max(20),
  appreciation: z.string().max(1000).optional(),
  suggestion: z.string().max(1000).optional(),
});

/** Academic year (April–March) for today in IST, e.g. `2026-27`. */
export function currentAcademicYear(now = new Date()): string {
  const [y, m] = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

async function assertOwnsChild(ctx: AuthContext, childId: string) {
  const user = await User.findOne({ _id: ctx.userId, schoolId: ctx.schoolId })
    .select('linkedStudentIds').lean<{ linkedStudentIds?: string[] }>();
  if (!user?.linkedStudentIds?.includes(childId)) throw new ForbiddenError('You do not have access to this student');
  const student = await studentRepository.findById(childId, ctx.schoolId);
  if (!student) throw new NotFoundError('Student');
  return student;
}

export const teacherFeedbackService = {
  async getStatus(childId: string, ctx: AuthContext): Promise<TeacherFeedbackStatus> {
    await assertOwnsChild(ctx, childId);
    const academicYear = currentAcademicYear();
    const existing = await TeacherFeedback.findOne({ schoolId: ctx.schoolId, studentId: childId, academicYear })
      .select('createdAt').lean<ITeacherFeedback>();
    return { academicYear, submitted: !!existing, submittedAt: existing ? new Date(existing.createdAt).toISOString() : undefined };
  },

  async submit(raw: unknown, ctx: AuthContext): Promise<TeacherFeedbackStatus> {
    const data: SubmitTeacherFeedbackPayload = submitSchema.parse(raw);
    const student = await assertOwnsChild(ctx, data.childId);
    const validQuestions = new Set(TEACHER_FEEDBACK_QUESTIONS.map((q) => q.id));
    const validValues = new Set(TEACHER_FEEDBACK_OPTIONS.map((o) => o.id));
    const answers = data.answers.filter((a) => validQuestions.has(a.questionId) && validValues.has(a.value));
    if (new Set(answers.map((a) => a.questionId)).size !== answers.length) throw new ValidationError('Duplicate answers');
    if (answers.length < TEACHER_FEEDBACK_QUESTIONS.length) throw new ValidationError('Please answer every question');

    const academicYear = currentAcademicYear();
    try {
      const doc = await TeacherFeedback.create({
        schoolId: ctx.schoolId,
        parentUserId: ctx.userId,
        studentId: data.childId,
        class: student.class,
        section: student.section,
        academicYear,
        answers,
        appreciation: data.appreciation?.trim() || undefined,
        suggestion: data.suggestion?.trim() || undefined,
      });
      return { academicYear, submitted: true, submittedAt: new Date(doc.createdAt).toISOString() };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw new ConflictError('Feedback for this year has already been submitted');
      throw err;
    }
  },

  /** Principal view: answer distribution per question + comments, never who wrote them. */
  async summary(ctx: AuthContext, year?: string): Promise<TeacherFeedbackSummary> {
    const academicYear = year && /^\d{4}-\d{2}$/.test(year) ? year : currentAcademicYear();
    const rows = await TeacherFeedback.find({ schoolId: ctx.schoolId, academicYear })
      .sort({ createdAt: -1 }).lean<ITeacherFeedback[]>();
    return {
      academicYear,
      responses: rows.length,
      questions: TEACHER_FEEDBACK_QUESTIONS.map((q) => {
        const counts: Record<string, number> = {};
        for (const r of rows) {
          const a = r.answers.find((x) => x.questionId === q.id);
          if (a) counts[a.value] = (counts[a.value] ?? 0) + 1;
        }
        return { questionId: q.id, hi: q.hi, en: q.en, counts };
      }),
      comments: rows
        .filter((r) => r.appreciation || r.suggestion)
        .map((r) => ({
          className: r.class,
          section: r.section,
          appreciation: r.appreciation,
          suggestion: r.suggestion,
          submittedAt: new Date(r.createdAt).toISOString(),
        })),
    };
  },
};
