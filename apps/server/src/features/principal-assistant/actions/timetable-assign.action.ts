import { z } from 'zod';
import { ActionDefinition, ActionPreview, ActionResultSummary, PreviewField, cardNotes } from '../action-registry';
import { choose, Choice } from '../action-choice';
import { optionalPeriod, pickField, yesNo } from '../action-fields';
import { AuthContext } from '../../../lib/auth-context';
import { PERMISSIONS } from '../../../lib/permissions';
import { classNameKey } from '../../../lib/class-name';
import { ValidationError } from '../../../middlewares/errorHandler';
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
  period: optionalPeriod,
  subject: z.string().trim().max(100).default(''),
  teacherName: z.string().trim().max(120).default(''),
  roomNumber: z.string().trim().max(50).default(''),
  clear: yesNo,
  pick: pickField,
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
  teacher: Choice<{ _id: unknown; fullName: string }>;
}

function defaultAcademicYear(): string {
  const y = new Date().getFullYear();
  return `${y}-${String(y + 1).slice(2)}`;
}

function resolveSlot(slots: IPeriodSlot[], n: number): IPeriodSlot | undefined {
  const real = slots.filter((s) => !s.isBreak).sort((a, b) => a.orderIndex - b.orderIndex);
  return real.find((s) => new RegExp(`^period\\s*${n}$`, 'i').test(s.name.trim())) ?? real[n - 1];
}

async function resolve(ctx: AuthContext, p: Params): Promise<Resolved> {
  const [classes, slots, allTeachers] = await Promise.all([
    schoolClassRepository.findAll(ctx.schoolId),
    periodSlotRepository.findAll(ctx.schoolId),
    p.teacherName
      ? Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, employmentStatus: 'active' })
          .sort({ fullName: 1 }).select('fullName').limit(500).lean<{ _id: unknown; fullName: string }[]>()
      : Promise.resolve([] as { _id: unknown; fullName: string }[]),
  ]);
  const teacher: Resolved['teacher'] = p.teacherName
    ? choose(allTeachers, {
      typed: p.teacherName, pick: p.pick, id: (t) => String(t._id), name: (t) => t.fullName,
      ask: 'Tell me which teacher.', none: `No active teacher called "${p.teacherName}" was found.`,
    })
    : { one: null };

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
  if (klass && slot && teacher.one) {
    // A grid period applies to every day of the week, so check each day.
    const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const found: string[] = [];
    for (const day of slot.daysApplicable ?? [1, 2, 3, 4, 5, 6]) {
      const clash = await timetableRepository.findConflictingTeacher(
        ctx.schoolId, '', day, String(slot._id), String(teacher.one._id), { class: klass.name, section: klass.section },
      );
      if (clash) found.push(`Class ${clash.class}-${clash.section} (${DAY[day] ?? day})`);
    }
    if (found.length) teacherClash = `${teacher.one.fullName} already teaches this period in ${found.join(', ')}. One teacher can't be in two classes at once - pick another teacher or period.`;
  }
  return { teacherClash, klass, classFound: !!cls, classSections: cls?.sections, slot, academicYear, term, current, teacher };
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
    if (r.teacher.problem) out.push(r.teacher.problem);
    if (r.teacherClash) out.push(r.teacherClash);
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
    const notes: string[] = [];
    const subject = p.subject || r.current?.subjectName || '';
    const teacher = r.teacher.one ? r.teacher.one.fullName : (p.teacherName || r.current?.teacherName || '');
    const fields: PreviewField[] = [
      ...(r.teacher.field ? [{ ...r.teacher.field, label: 'Which teacher' }] : []),
      { key: 'className', label: 'Class', value: r.klass?.name ?? p.className, type: 'text', editable: true },
      { key: 'section', label: 'Section', value: r.klass?.section ?? p.section, type: 'text', editable: true },
      { key: 'period', label: 'Period', value: p.period || '', type: 'text', editable: true },
    ];
    if (p.clear) {
      if (r.current) notes.push(`This will empty the period (currently ${r.current.subjectName}${r.current.teacherName ? ` - ${r.current.teacherName}` : ''}).`);
    } else {
      fields.push(
        { key: 'subject', label: 'Subject', value: subject, type: 'text', editable: true },
        { key: 'teacherName', label: 'Teacher', value: teacher, type: 'text', editable: true },
        { key: 'roomNumber', label: 'Room / Lab', value: p.roomNumber || r.current?.roomNumber || '', type: 'text', editable: true },
      );
      if (r.current) notes.push(`Currently: ${r.current.subjectName}${r.current.teacherName ? ` - ${r.current.teacherName}` : ''}. It will be replaced.`);
    }
    return { title: p.clear ? 'Clear timetable period' : 'Set timetable period', fields, ...cardNotes(problems(p, r), notes) };
  },

  async execute(ctx, params) {
    const r = await resolve(ctx, params);
    const issues = problems(params, r);
    if (issues.length || !r.klass || !r.slot) throw new ValidationError(issues[0] ?? 'Could not resolve that period.');

    const label = `Class ${r.klass.name}-${r.klass.section}, ${r.slot.name}`;
    if (params.clear) {
      await timetableService.setMasterGridCell({
        class: r.klass.name, section: r.klass.section, academicYear: r.academicYear, term: r.term, slotId: String(r.slot._id), subjectName: '',
      }, ctx);
      return { summary: `${label} is now empty.` };
    }

    const teacher = r.teacher.one ? { id: String(r.teacher.one._id), name: r.teacher.one.fullName } : undefined;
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
