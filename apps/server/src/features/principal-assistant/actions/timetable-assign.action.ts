import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, PreviewField } from '../action-registry';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { classNameKey } from '../../../lib/class-name';
import { ValidationError } from '../../../middlewares/errorHandler';
import { escapeRegex } from '../query-params';
import { timetableService } from '../../timetable/timetable.service';
import { timetableRepository } from '../../timetable/timetable.repository';
import { periodSlotRepository } from '../../timetable/timetable.period.repository';
import { schoolClassRepository } from '../../school-classes/school-class.repository';
import { Teacher } from '../../teachers/teacher.model';
import { IPeriodSlot } from '../../timetable/timetable.period.model';

// ── "Set a period on the School Timetable" ───────────────────────────────────
// Same write path as the master-grid cell editor (timetableService.setMasterGridCell):
// one fixed weekly pattern per class-section x period. Fields the Principal does
// not mention keep whatever the cell already holds, so "put Mrs Gupta on 6A
// period 3" changes only the teacher.

const schema = z.object({
  className: z.string().trim().max(20).default(''),
  section: z.string().trim().max(10).default(''),
  period: z.coerce.number().int().min(0).max(20).default(0),
  subject: z.string().trim().max(100).default(''),
  teacherName: z.string().trim().max(120).default(''),
  roomNumber: z.string().trim().max(50).default(''),
  clear: z.coerce.boolean().default(false),
});
type Params = z.infer<typeof schema>;

interface Resolved {
  klass?: { name: string; section: string };
  classFound?: boolean;
  teacherClash?: string;
  classSections?: string[];
  slot?: IPeriodSlot;
  academicYear: string;
  term?: string;
  current?: { subjectName: string; teacherId?: string; teacherName?: string; roomNumber?: string };
  teachers: { _id: unknown; fullName: string }[];
}

function defaultAcademicYear(): string {
  const y = new Date().getFullYear();
  return `${y}-${String(y + 1).slice(2)}`;
}

function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

const NAME_NOISE = new Set(['mr', 'mrs', 'ms', 'miss', 'sir', 'madam', 'maam', 'dr', 'ji', 'sri', 'shri']);

/** Teachers whose name tokens each loosely match what was typed (1-2 letters off, any order). */
function fuzzyTeachers<T extends { fullName: string }>(all: T[], typed: string): T[] {
  const tokens = typed.toLowerCase().split(/[^a-z]+/).filter((t) => t.length > 1 && !NAME_NOISE.has(t));
  if (!tokens.length) return [];
  const scored = all.map((t) => {
    const nameTokens = t.fullName.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    let total = 0;
    for (const tok of tokens) {
      const best = Math.min(...nameTokens.map((n) => editDistance(tok, n)), 99);
      if (best > (tok.length >= 4 ? 2 : 1)) return { t, score: 99 };
      total += best;
    }
    return { t, score: total };
  }).filter((x) => x.score < 99).sort((a, b) => a.score - b.score);
  if (!scored.length) return [];
  return scored.filter((x) => x.score === scored[0].score).slice(0, 5).map((x) => x.t);
}

function resolveSlot(slots: IPeriodSlot[], n: number): IPeriodSlot | undefined {
  const real = slots.filter((s) => !s.isBreak).sort((a, b) => a.orderIndex - b.orderIndex);
  return real.find((s) => new RegExp(`^period\\s*${n}$`, 'i').test(s.name.trim())) ?? real[n - 1];
}

async function resolve(ctx: AuthContext, p: Params): Promise<Resolved> {
  const [classes, slots, exactTeachers] = await Promise.all([
    schoolClassRepository.findAll(ctx.schoolId),
    periodSlotRepository.findAll(ctx.schoolId),
    p.teacherName
      ? Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, employmentStatus: 'active', fullName: new RegExp(escapeRegex(p.teacherName), 'i') })
          .select('fullName').limit(5).lean<{ _id: unknown; fullName: string }[]>()
      : Promise.resolve([] as { _id: unknown; fullName: string }[]),
  ]);

  // Typo tolerance: "Rahul Vermaa", "rahull verma", "Verma Rahul" still find the teacher.
  let teachers = exactTeachers;
  if (p.teacherName && teachers.length === 0) {
    const all = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, employmentStatus: 'active' })
      .select('fullName').limit(500).lean<{ _id: unknown; fullName: string }[]>();
    teachers = fuzzyTeachers(all, p.teacherName);
  }

  const cls = p.className ? classes.find((c) => classNameKey(c.name) === classNameKey(p.className)) : undefined;
  // Lenient section match: ignore case/spaces/punctuation ("a", "A.", "Section A"), and
  // a class with a single section needs no section at all.
  const wanted = p.section.toUpperCase().replace(/^SECTION\s*/, '').replace(/[^A-Z0-9]/g, '');
  const section = cls
    ? cls.sections.find((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '') === wanted)
      ?? (wanted ? cls.sections.find((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '') === wanted[0]) : undefined)
      ?? (!wanted && cls.sections.length === 1 ? cls.sections[0] : undefined)
    : undefined;
  const klass = cls && section ? { name: cls.name, section } : undefined;
  const slot = p.period ? resolveSlot(slots, p.period) : undefined;

  let academicYear = defaultAcademicYear();
  let term: string | undefined;
  let current: Resolved['current'];
  if (klass) {
    const tt = await timetableRepository.findByClassSectionAnyYear(ctx.schoolId, klass.name, klass.section);
    if (tt) {
      academicYear = tt.academicYear;
      term = tt.term || undefined;
      if (slot) {
        current = tt.entries.filter((e) => e.slotId === String(slot._id)).sort((a, b) => a.dayOfWeek - b.dayOfWeek)[0];
      }
    }
  }
  // Warn up-front (not only on Confirm) if this teacher is already teaching another class then.
  let teacherClash: string | undefined;
  if (klass && slot && teachers.length === 1) {
    // A grid period applies to every day of the week, so check each day.
    const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const found: string[] = [];
    for (const day of slot.daysApplicable ?? [1, 2, 3, 4, 5, 6]) {
      const clash = await timetableRepository.findConflictingTeacher(
        ctx.schoolId, '', day, String(slot._id), String(teachers[0]._id), { class: klass.name, section: klass.section },
      );
      if (clash) found.push(`Class ${clash.class}-${clash.section} (${DAY[day] ?? day})`);
    }
    if (found.length) teacherClash = `${teachers[0].fullName} already teaches this period in ${found.join(', ')}. One teacher can't be in two classes at once - pick another teacher or period.`;
  }
  return { teacherClash, klass, classFound: !!cls, classSections: cls?.sections, slot, academicYear, term, current, teachers };
}

function problems(p: Params, r: Resolved): string[] {
  const out: string[] = [];
  if (!p.className) out.push('Tell me the class and section, e.g. "6 A".');
  else if (!r.klass) {
    out.push(r.classFound
      ? `Class ${p.className} has no section "${p.section}". Available: ${r.classSections?.join(', ') || 'none'}.`
      : `I could not find Class ${p.className} in the school.`);
  }
  if (!p.period) out.push('Tell me which period.');
  else if (!r.slot) out.push(`Period ${p.period} does not exist in the period setup.`);
  if (!p.clear) {
    if (p.teacherName && r.teachers.length === 0) out.push(`No active teacher matching "${p.teacherName}" was found.`);
    if (r.teacherClash) out.push(r.teacherClash);
    if (r.teachers.length > 1) out.push(`Several teachers match: ${r.teachers.map((t) => t.fullName).join(', ')}. Use the full name.`);
    if (!p.subject && !r.current?.subjectName) out.push('This period is empty - tell me the subject too.');
  } else if (!r.current) out.push('That period is already empty.');
  return out;
}

export const assignTimetablePeriodAction: ActionDefinition<Params, Resolved, { summary: string }> = {
  id: 'SET_TIMETABLE_PERIOD',
  description:
    'Fill in, change or clear the subject / teacher / room of ONE period for a class on the School Timetable grid - ' +
    '"put Maths with Mrs Gupta in 6A period 1", "change period 3 of 7B to Science", "Hindi teacher for 5A period 2 should be Rahul sir", "clear period 4 of 8A".',
  requiredPermission: PERMISSIONS.ADMINISTRATION_MANAGE,
  paramsSchema: schema,
  paramsShapeDescription: `
Fields:
- className (string): grade only, numeral style as written (e.g. "6", "VII", "Nursery"); no word "Class".
- section (string): the section letter, e.g. "A".
- period (integer): the period number, 0 if not stated.
- subject (string): the subject to set, empty string if not stated.
- teacherName (string): the teacher to set, name only, empty string if not stated.
- roomNumber (string): room or lab if stated, else empty string.
- clear (boolean): true only if the Principal wants the period emptied / removed.`.trim(),

  async buildPreview(ctx, params) { return resolve(ctx, params); },

  describePreview(r, p): ActionPreview {
    const warnings = problems(p, r);
    const subject = p.subject || r.current?.subjectName || '';
    const teacher = r.teachers.length === 1 ? r.teachers[0].fullName : (p.teacherName || r.current?.teacherName || '');
    const fields: PreviewField[] = [
      { key: 'className', label: 'Class', value: r.klass?.name ?? p.className, type: 'text', editable: true },
      { key: 'section', label: 'Section', value: r.klass?.section ?? p.section, type: 'text', editable: true },
      { key: 'period', label: 'Period', value: p.period || '', type: 'text', editable: true },
    ];
    if (p.clear) {
      if (r.current) warnings.push(`This will empty the period (currently ${r.current.subjectName}${r.current.teacherName ? ` - ${r.current.teacherName}` : ''}).`);
    } else {
      fields.push(
        { key: 'subject', label: 'Subject', value: subject, type: 'text', editable: true },
        { key: 'teacherName', label: 'Teacher', value: teacher, type: 'text', editable: true },
        { key: 'roomNumber', label: 'Room / Lab', value: p.roomNumber || r.current?.roomNumber || '', type: 'text', editable: true },
      );
      if (r.current) warnings.push(`Currently: ${r.current.subjectName}${r.current.teacherName ? ` - ${r.current.teacherName}` : ''}. It will be replaced.`);
    }
    return { title: p.clear ? 'Clear timetable period' : 'Set timetable period', fields, warnings: warnings.length ? warnings : undefined };
  },

  async execute(ctx, params) {
    const r = await resolve(ctx, params);
    const issues = problems(params, r).filter((x) => !x.startsWith('Currently'));
    if (issues.length || !r.klass || !r.slot) throw new ValidationError(issues[0] ?? 'Could not resolve that period.');

    const label = `Class ${r.klass.name}-${r.klass.section}, ${r.slot.name}`;
    if (params.clear) {
      await timetableService.setMasterGridCell({
        class: r.klass.name, section: r.klass.section, academicYear: r.academicYear, term: r.term, slotId: String(r.slot._id), subjectName: '',
      }, ctx);
      return { summary: `${label} is now empty.` };
    }

    const teacher = r.teachers.length === 1 ? { id: String(r.teachers[0]._id), name: r.teachers[0].fullName } : undefined;
    const subjectName = params.subject || r.current?.subjectName || '';
    await timetableService.setMasterGridCell({
      class: r.klass.name, section: r.klass.section, academicYear: r.academicYear, term: r.term, slotId: String(r.slot._id),
      subjectName,
      teacherId: teacher?.id ?? (params.teacherName ? undefined : r.current?.teacherId),
      teacherName: teacher?.name ?? (params.teacherName ? undefined : r.current?.teacherName),
      roomNumber: params.roomNumber || r.current?.roomNumber || undefined,
    }, ctx);
    return { summary: `${label} is now ${subjectName}${teacher ? ` with ${teacher.name}` : r.current?.teacherName && !params.teacherName ? ` with ${r.current.teacherName}` : ''}.` };
  },

  describeResult: (r): ActionResultSummary => ({ summary: r.summary }),
};
