import { z } from 'zod';
import {
  personalityBandForClass,
  personalityCycleKeyForDate,
  personalityCycleLabel,
  personalityQuestionById,
  personalityQuestionsForBand,
  type PersonalityClassBundle,
  type PersonalityProfile,
  type PersonalityQuestion,
  type PersonalityTrait,
  type ParentPersonalityBundle,
  type SavePersonalityParentSummary,
} from '@schoolos/types';
import { PersonalityEvaluation, IPersonalityEvaluation } from './personality-evaluation.model';
import { composePersonalitySummary } from './personality-summary';
import { draftParentSummary } from './parent-summary.draft';
import { studentRepository } from '../students/student.repository';
import { classTeacherRepository } from '../classes/class-teacher.repository';
import { attendanceRepository } from '../attendance/attendance.repository';
import { marksRepository } from '../marks/marks.repository';
import { User } from '../users/user.model';
import { Teacher } from '../teachers/teacher.model';
import { auditService } from '../audit/audit.service';
import { AuthContext } from '../../lib/auth-context';
import { ForbiddenError, NotFoundError, ValidationError } from '../../middlewares/errorHandler';

const saveSchema = z.object({
  answers: z.array(z.object({ questionId: z.string().min(1), values: z.array(z.string().min(1)).max(12) })).max(40),
  note: z.string().max(1000).optional(),
  submit: z.boolean(),
});

const text = (max: number) => z.string().trim().min(1).max(max);
const parentSummarySchema = z.object({ hi: text(800), en: text(800), tryHi: text(400), tryEn: text(400), fromAi: z.boolean().optional() });

/** Same answers, whatever order they were tapped in. */
const answersKey = (answers: { questionId: string; values: string[] }[]) =>
  answers.map((a) => `${a.questionId}:${[...a.values].sort().join(',')}`).sort().join('|');

/** A submitted survey needs at least this share of its questions answered —
 *  a teacher may not know every child's food habits yet, and that is fine. */
const MIN_ANSWERED_RATIO = 0.6;

async function resolveTeacherId(ctx: AuthContext): Promise<string> {
  const user = (await User.findById(ctx.userId).select('email').lean()) as { email?: string } | null;
  if (!user?.email) throw new ForbiddenError('Your account has no email — cannot verify class assignment');
  const teacher = (await Teacher.findOne({ schoolId: ctx.schoolId, email: user.email, isDeleted: false })
    .select('_id').lean()) as { _id: unknown } | null;
  if (!teacher) throw new ForbiddenError('Teacher profile not found');
  return String(teacher._id);
}

/** Personality is a holistic observation, so only the class teacher (or leadership) may fill it. */
async function assertCanEvaluate(ctx: AuthContext, cls: string, section: string): Promise<void> {
  if (ctx.role !== 'teacher') return;
  const teacherId = await resolveTeacherId(ctx);
  const a = await classTeacherRepository.findOne(ctx.schoolId, cls, section);
  if (!a || a.teacherId !== teacherId) {
    throw new ForbiddenError('Only the class teacher can fill the personality survey for this class');
  }
}

/** Old numeric-score docs (pre-qualitative) have no `answers`; they never count as filled. */
const hasAnswers = (e: IPersonalityEvaluation) => Array.isArray(e.answers) && e.answers.length > 0;

const toDto = (e: IPersonalityEvaluation) => ({
  _id: String(e._id),
  studentId: e.studentId,
  class: e.class,
  section: e.section,
  cycleKey: e.cycleKey,
  answers: e.answers ?? [],
  note: e.note,
  status: e.status,
  evaluatedByName: e.evaluatedByName,
  submittedAt: e.submittedAt ? new Date(e.submittedAt).toISOString() : undefined,
  updatedAt: new Date(e.updatedAt).toISOString(),
});

/** Start of the current academic year (1 April) as YYYY-MM-DD, in IST terms. */
function academicYearStart(today: string): string {
  const [y, m] = today.split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
}

function traitFor(q: PersonalityQuestion, values: string[], earlier: IPersonalityEvaluation[]): PersonalityTrait {
  const selected = values
    .map((v) => q.options.find((o) => o.id === v))
    .filter((o): o is NonNullable<typeof o> => !!o)
    .map((o) => ({ id: o.id, hi: o.hi, en: o.en }));
  const trait: PersonalityTrait = { questionId: q.id, domain: q.domain, kind: q.kind, hi: q.hi, en: q.en, selected };
  if (q.kind === 'spectrum' && q.options.length > 1) {
    const pos = (id?: string) => {
      const i = q.options.findIndex((o) => o.id === id);
      return i < 0 ? null : i / (q.options.length - 1);
    };
    trait.position = pos(values[0]) ?? undefined;
    const first = q.options[0];
    const last = q.options[q.options.length - 1];
    trait.lowHi = first.hi; trait.lowEn = first.en; trait.highHi = last.hi; trait.highEn = last.en;
    trait.earlier = earlier.flatMap((e) => {
      const a = e.answers.find((x) => x.questionId === q.id);
      const p = pos(a?.values[0]);
      return p == null ? [] : [{ cycleKey: e.cycleKey, position: p }];
    });
  }
  return trait;
}

async function buildProfile(
  schoolId: string,
  student: { _id: unknown; fullName: string; class: string; section: string },
  includeNote: boolean,
): Promise<PersonalityProfile | null> {
  const studentId = String(student._id);
  const all = await PersonalityEvaluation.find({ schoolId, studentId, status: 'submitted', isDeleted: false })
    .sort({ cycleKey: -1 }).limit(7).lean<IPersonalityEvaluation[]>();
  const withAnswers = all.filter(hasAnswers);
  const latest = withAnswers[0];
  if (!latest) return null;
  const earlier = withAnswers.slice(1).reverse(); // oldest → newest

  const band = personalityBandForClass(latest.class);
  const traits: PersonalityTrait[] = latest.answers
    .map((a) => {
      const q = personalityQuestionById(a.questionId);
      return q ? traitFor(q, a.values, earlier) : null;
    })
    .filter((t): t is PersonalityTrait => !!t && (t.selected.length > 0));
  // Keep the band's question order.
  const order = new Map(personalityQuestionsForBand(band).map((q, i) => [q.id, i]));
  traits.sort((a, b) => (order.get(a.questionId) ?? 99) - (order.get(b.questionId) ?? 99));

  // ── Attendance (this academic year) ──
  const today = attendanceRepository.todayString();
  const since = academicYearStart(today);
  const att = await attendanceRepository.getSummary(schoolId, { studentId, dateFrom: since, dateTo: today });
  const attended = att.present + att.late + att.half_day;
  const attendance = {
    percent: att.total > 0 ? Math.round((attended / att.total) * 100) : null,
    presentDays: attended,
    totalDays: att.total,
    sinceLabel: new Date(`${since}T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
  };

  // ── Exam results (published marks only) ──
  const marks = await marksRepository.findAll(schoolId, { studentId, workflowStatus: 'published', limit: 500 });
  const scored = marks.records.filter((m) => typeof m.percentage === 'number');
  const bySubject = new Map<string, number[]>();
  const byExam = new Map<string, { at: number; pcts: number[] }>();
  for (const m of scored) {
    const list = bySubject.get(m.subjectName) ?? [];
    list.push(m.percentage as number);
    bySubject.set(m.subjectName, list);
    const ex = byExam.get(m.examId) ?? { at: 0, pcts: [] };
    ex.at = Math.max(ex.at, new Date(m.enteredAt).getTime());
    ex.pcts.push(m.percentage as number);
    byExam.set(m.examId, ex);
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const exams = [...byExam.values()].sort((a, b) => a.at - b.at);
  let trend: 'up' | 'steady' | 'down' | null = null;
  if (exams.length >= 2) {
    const d = mean(exams[exams.length - 1].pcts) - mean(exams[exams.length - 2].pcts);
    trend = d > 2 ? 'up' : d < -2 ? 'down' : 'steady';
  }
  const academics = {
    averagePercent: scored.length ? Math.round(mean(scored.map((m) => m.percentage as number))) : null,
    trend,
    subjects: [...bySubject.entries()].map(([subject, xs]) => ({ subject, percent: Math.round(mean(xs)) })),
  };

  const first = student.fullName.trim().split(/\s+/)[0] ?? student.fullName;
  const { summary, habits } = composePersonalitySummary({
    firstName: first, band, cycleLabel: personalityCycleLabel(latest.cycleKey, true), traits, attendance, academics,
  });

  return {
    childId: studentId,
    name: student.fullName,
    class: student.class,
    section: student.section,
    band,
    cycleKey: latest.cycleKey,
    cycleLabel: personalityCycleLabel(latest.cycleKey, true),
    submittedAt: latest.submittedAt ? new Date(latest.submittedAt).toISOString() : undefined,
    traits,
    attendance,
    academics,
    summary,
    habits,
    evaluatedByName: latest.evaluatedByName,
    ...(latest.parentSummary ? {
      parentSummary: { ...latest.parentSummary, checkedAt: new Date(latest.parentSummary.checkedAt).toISOString() },
    } : {}),
    ...(includeNote && latest.note ? { note: latest.note } : {}),
  };
}

export const personalityEvaluationService = {
  async getClass(cls: string, section: string, ctx: AuthContext): Promise<PersonalityClassBundle> {
    await assertCanEvaluate(ctx, cls, section);
    const cycleKey = personalityCycleKeyForDate();
    const [{ students }, evals] = await Promise.all([
      studentRepository.findAll(ctx.schoolId, { class: cls, section, status: 'active', limit: 500 }),
      PersonalityEvaluation.find({ schoolId: ctx.schoolId, class: cls, section, cycleKey, isDeleted: false }).lean<IPersonalityEvaluation[]>(),
    ]);
    const byStudent = new Map(evals.filter(hasAnswers).map((e) => [e.studentId, e]));
    return {
      cycleKey,
      cycleLabel: personalityCycleLabel(cycleKey, true),
      band: personalityBandForClass(cls),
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

  /** Every cycle of a student (newest first) — drives the "last time" hints. */
  async getStudentHistory(studentId: string, ctx: AuthContext) {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);
    const evals = await PersonalityEvaluation.find({ schoolId: ctx.schoolId, studentId, isDeleted: false })
      .sort({ cycleKey: -1 }).lean<IPersonalityEvaluation[]>();
    return evals.filter(hasAnswers).map(toDto);
  },

  async save(studentId: string, rawInput: unknown, ctx: AuthContext) {
    const data = saveSchema.parse(rawInput);
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);

    const cycleKey = personalityCycleKeyForDate();
    const questions = personalityQuestionsForBand(personalityBandForClass(student.class));
    const byId = new Map(questions.map((q) => [q.id, q]));

    const answers: { questionId: string; values: string[] }[] = [];
    for (const a of data.answers) {
      const q = byId.get(a.questionId);
      if (!q) continue; // not part of this class's set
      const values = [...new Set(a.values)].filter((v) => q.options.some((o) => o.id === v));
      if (values.length === 0) continue;
      if (q.kind !== 'multi' && values.length > 1) throw new ValidationError(`Only one answer allowed for ${q.id}`);
      answers.push({ questionId: q.id, values });
    }
    if (new Set(answers.map((a) => a.questionId)).size !== answers.length) throw new ValidationError('Duplicate answers');
    if (data.submit && answers.length < Math.ceil(questions.length * MIN_ANSWERED_RATIO)) {
      throw new ValidationError(`Please answer at least ${Math.ceil(questions.length * MIN_ANSWERED_RATIO)} of the ${questions.length} questions before submitting`);
    }

    const before = await PersonalityEvaluation.findOne({ schoolId: ctx.schoolId, studentId, cycleKey }).lean<IPersonalityEvaluation>();
    const changed = answersKey(before?.answers ?? []) !== answersKey(answers);

    const doc = await PersonalityEvaluation.findOneAndUpdate(
      { schoolId: ctx.schoolId, studentId, cycleKey },
      {
        $set: {
          class: student.class,
          section: student.section,
          answers,
          note: data.note ?? '',
          status: data.submit ? 'submitted' : 'draft',
          evaluatedById: ctx.userId,
          evaluatedByName: ctx.displayName,
          isDeleted: false,
          ...(data.submit ? { submittedAt: new Date() } : {}),
        },
        // The note parents read was written from the old answers.
        ...(changed ? { $unset: { parentSummary: 1 } } : {}),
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

  /** Teacher/principal report view (includes the teacher's private note). */
  async getProfile(studentId: string, ctx: AuthContext): Promise<PersonalityProfile | null> {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);
    return buildProfile(ctx.schoolId, student, true);
  },

  /** Draft of the note parents read, for the teacher to check. Nothing is saved. */
  async draftParentSummary(studentId: string, ctx: AuthContext): Promise<SavePersonalityParentSummary> {
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);
    const profile = await buildProfile(ctx.schoolId, student, false);
    if (!profile) throw new ValidationError('Submit the survey first');
    return draftParentSummary(profile, student.gender);
  },

  async saveParentSummary(studentId: string, rawInput: unknown, ctx: AuthContext): Promise<void> {
    const data = parentSummarySchema.parse(rawInput);
    const student = await studentRepository.findById(studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');
    await assertCanEvaluate(ctx, student.class, student.section);
    // The survey parents see is the newest submitted one.
    const saved = await PersonalityEvaluation.findOneAndUpdate(
      { schoolId: ctx.schoolId, studentId, status: 'submitted', isDeleted: false, 'answers.0': { $exists: true } },
      { $set: { parentSummary: { ...data, checkedByName: ctx.displayName, checkedAt: new Date() } } },
      { sort: { cycleKey: -1 } },
    );
    if (!saved) throw new ValidationError('Submit the survey first');
  },

  /** Parent view: latest submitted survey as a report, teacher's private note stripped.
   *  Caller must have verified ownership. */
  async getForParent(childId: string, schoolId: string): Promise<ParentPersonalityBundle> {
    const student = await studentRepository.findById(childId, schoolId);
    if (!student) throw new NotFoundError('Student');
    return { childId, profile: await buildProfile(schoolId, student, false) };
  },
};
