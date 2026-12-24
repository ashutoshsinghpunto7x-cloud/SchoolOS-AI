// "Who is the class teacher of 7B?", "timetable of 6A today", "who teaches maths in class 6":
// questions about one class's set-up, answered from the class-teacher and timetable records
// alone (no model call). Each returns null when it can't help, so normal routing carries on.

import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { Timetable } from '../timetable/timetable.model';
import { PeriodSlot } from '../timetable/timetable.period.model';
import { classNameVariants } from '../../lib/class-name';
import { attendanceRepository } from '../attendance/attendance.repository';
import type { AuthContext } from '../../lib/auth-context';
import { readSlots } from './nlu/slots';

export type ClassInfoKind = 'class_teacher' | 'timetable' | 'subject_teacher';

const CLASS_TEACHER = /\bclass\s*-?\s*teachers?\b|क्लास\s*टीचर|कक्षा\s*(?:अध्यापक|शिक्षक)/i;
const ATTENDANCE_WORD = /\b(?:present|absent|attendance|came|come|late|on\s+leave|aaya|aayi|aaye)\b|उपस्थित|अनुपस्थित/i;
const TIMETABLE = /\btime\s*-?\s*table\b|\bschedule\b|\bperiods\b|\bsamay\s+sarani\b|समय\s*सारणी|टाइम\s*टेबल/i;
const WHO_TEACHES = /\bwho\s+(?:teaches|takes|is\s+teaching|handles)\b|\bteacher\s+(?:of|for)\b|\bkaun\s+(?:padhata|padhati|padhate|leta|leti)\b|कौन\s+पढ़ा/i;
const COMMAND = /^\s*(?:please\s+)?(?:mark|assign|appoint|make|change|set|send|message|notify|tell|ask|remind|call|open|move|swap|edit)\b/i;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function classInfoKind(message: string, today: string): ClassInfoKind | null {
  if (COMMAND.test(message)) return null;
  const s = readSlots(message, today);
  if (!s.className) return null;
  if (CLASS_TEACHER.test(message) && !ATTENDANCE_WORD.test(message)) return 'class_teacher';
  if (WHO_TEACHES.test(message) && s.subject) return 'subject_teacher';
  if (TIMETABLE.test(message) && !s.nameCandidates.some((n) => n.honorific)) return 'timetable';
  return null;
}

const label = (cls: string, section?: string | null) => `${cls}${section ?? ''}`;

export async function buildClassInfoReply(ctx: AuthContext, message: string, kind: ClassInfoKind): Promise<string | null> {
  const today = attendanceRepository.todayString();
  const s = readSlots(message, today);
  if (!s.className) return null;
  const classes = { $in: classNameVariants(s.className) };
  const sectionFilter = s.section ? { section: s.section } : {};

  if (kind === 'class_teacher') {
    const rows = await ClassTeacherAssignment.find({ schoolId: ctx.schoolId, class: classes, ...sectionFilter })
      .sort({ section: 1 }).lean<{ class: string; section: string; teacherName: string }[]>();
    if (!rows.length) return `No class teacher is set for class ${label(s.className, s.section)}.`;
    if (rows.length === 1) return `${rows[0].teacherName} is the class teacher of ${label(rows[0].class, rows[0].section)}.`;
    return `Class teachers of class ${s.className}:\n${rows.map((r) => `- ${label(r.class, r.section)}: ${r.teacherName}`).join('\n')}`;
  }

  const timetables = await Timetable.find({ schoolId: ctx.schoolId, class: classes, ...sectionFilter, status: 'published', isDeleted: false })
    .sort({ section: 1 }).lean();
  if (!timetables.length) return `No published timetable for class ${label(s.className, s.section)} yet.`;
  const slots = await PeriodSlot.find({ schoolId: ctx.schoolId, isDeleted: false }).sort({ orderIndex: 1 })
    .lean<{ _id: unknown; name: string; startTime: string; orderIndex: number }[]>();
  const slotOf = new Map(slots.map((sl) => [String(sl._id), sl]));
  const order = (id: string) => slotOf.get(id)?.orderIndex ?? 99;

  if (kind === 'subject_teacher') {
    const want = s.subject!.toLowerCase().slice(0, 4);
    const lines = timetables.flatMap((t) => {
      const names = new Set(t.entries
        .filter((e) => e.teacherName && e.subjectName.toLowerCase().replace(/^mathematics/, 'maths').startsWith(want))
        .map((e) => e.teacherName!));
      return names.size ? [`- ${label(t.class, t.section)}: ${[...names].join(', ')}`] : [];
    });
    if (!lines.length) return `The timetable doesn't show who teaches ${s.subject} in class ${label(s.className, s.section)}.`;
    return lines.length === 1
      ? `${lines[0].replace(/^- [^:]+: /, '')} teaches ${s.subject} in class ${label(timetables[0].class, timetables[0].section)}.`.replace(/^(.)/, (c) => c.toUpperCase())
      : `${s.subject} in class ${s.className}:\n${lines.join('\n')}`;
  }

  // Timetable for one day: the day named, else today.
  const date = s.date ?? today;
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  const when = date === today ? 'today' : `on ${DAYS[day]}`;
  const blocks = timetables.map((t) => {
    const rows = t.entries.filter((e) => e.dayOfWeek === day).sort((a, b) => order(a.slotId) - order(b.slotId));
    if (!rows.length) return `Class ${label(t.class, t.section)} has no periods ${when}.`;
    const body = rows.map((e) => {
      const sl = slotOf.get(e.slotId);
      return `- ${sl ? `${sl.name}${sl.startTime ? ` (${sl.startTime})` : ''}` : 'Period'}: ${e.subjectName}${e.teacherName ? `, ${e.teacherName}` : ''}`;
    }).join('\n');
    return `Class ${label(t.class, t.section)} ${when}:\n${body}`;
  });
  return blocks.join('\n\n');
}
