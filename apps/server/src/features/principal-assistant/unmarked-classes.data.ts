// "Which classes haven't marked attendance?" — answered from the same list the
// dashboard's "Remind all" uses, with who is due to mark each class. No model call.

import { findUnmarkedClasses, isNonSchoolDay } from '../attendance/attendance-reminder.job';
import { attendanceRepository } from '../attendance/attendance.repository';
import { teacherRepository } from '../teachers/teacher.repository';
import type { AuthContext } from '../../lib/auth-context';

export const UNMARKED_INTENT = 'UNMARKED_ATTENDANCE_CLASSES';

const NOT_MARKED = /\b(?:not|nahi|nahin|haven'?t|hasn'?t|have\s+not|has\s+not|yet\s+to|still)\b.{0,30}\bmark|\bun-?marked\b|\bmark\w*\b.{0,20}\b(?:nahi|nahin|pending|baki|baaki)\b|\bpending\s+attendance\b|\battendance\s+(?:not|nahi)\s+(?:marked|lagi|hui|laga)\b|\b(?:hazri|haziri|haajri|hajri|attendance)\s+(?:abhi\s+tak\s+|ab\s+tak\s+)?(?:nahi|nahin|nhi)\s+(?:lagi|laga|lagai|lagayi|hui|li|marked)\b|हाज़िरी\s+नहीं|हाजिरी\s+नहीं|उपस्थिति\s+नहीं/i;
const ABOUT_CLASSES = /\b(?:class(?:es)?|sections?|kaksha|kakshaon|which|kaun|kin|kis|attendance|hazri|haziri)\b|कक्षा|कौन|किन/i;

export const REMIND_THEM = /^\s*(?:ok(?:ay)?\s*,?\s*|yes\s*,?\s*|haan\s*,?\s*|हाँ\s*,?\s*)?(?:please\s+)?(?:remind|send\s+(?:a\s+)?reminders?|yaad\s+dila\w*|ping|(?:उन्हें\s+|सबको\s+)?याद\s+दिला\S*)(?:\s+(?:them|all|everyone|those\s+teachers|the\s+teachers|teachers|sabko|unko|दो|दें))?(?:\s+(?:now|please|abhi))?\s*[.!?।]*\s*$/i;

export function isUnmarkedClassesQuestion(message: string): boolean {
  return NOT_MARKED.test(message) && ABOUT_CLASSES.test(message) && !/\b(?:teachers?|staff)\s+(?:attendance|check)/i.test(message);
}

export async function buildUnmarkedClassesReply(ctx: AuthContext): Promise<{ text: string; canRemind: boolean }> {
  const date = attendanceRepository.todayString();
  if (await isNonSchoolDay(ctx.schoolId, date)) return { text: 'Today is a holiday, so no class needs to mark attendance.', canRemind: false };
  const { unmarked, markersByClass, key } = await findUnmarkedClasses(ctx.schoolId, date);
  if (!unmarked.length) return { text: 'Every class has marked attendance today.', canRemind: false };
  const ids = [...new Set(unmarked.flatMap((c) => markersByClass.get(key(c.class, c.section)) ?? []))];
  const teachers = ids.length ? await teacherRepository.findByIds(ids, ctx.schoolId) : [];
  const nameOf = new Map(teachers.map((t) => [String(t._id), t.fullName]));
  const lines = unmarked.map((c) => {
    const who = (markersByClass.get(key(c.class, c.section)) ?? []).map((id) => nameOf.get(id)).filter(Boolean);
    return `- ${c.class}-${c.section}: ${who.length ? who.join(', ') : 'no class teacher set'}`;
  });
  const n = unmarked.length;
  return { text: `${n} class${n === 1 ? ' has' : 'es have'} not marked attendance today:\n${lines.join('\n')}`, canRemind: true };
}
