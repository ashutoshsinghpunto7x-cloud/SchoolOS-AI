// ── Which school year an exam belongs to ───────────────────────────────────
// "Half Yearly" is held every year. Without this, last year's marks would be
// averaged into this year's, or shown as if they were the same exam.

import { SchoolSettings } from '../school-settings/school-settings.model';
import type { AuthContext } from '../../lib/auth-context';

export interface DatedExam { startDate?: Date; createdAt?: Date }

/** "-04-01", or the day this school's own year starts on. */
export async function yearStart(ctx: AuthContext): Promise<string> {
  const s = await SchoolSettings.findOne({ schoolId: ctx.schoolId }).select('academicYearStart').lean<{ academicYearStart?: Date }>();
  return s?.academicYearStart ? new Date(new Date(s.academicYearStart).getTime() + 330 * 60_000).toISOString().slice(4, 10) : '-04-01';
}

export const yearOfDay = (day: string, start: string): number => Number(day.slice(0, 4)) - (day.slice(4) < start ? 1 : 0);
export function examYear(e: DatedExam, start: string): number | null {
  const at = e.startDate ?? e.createdAt;
  return at ? yearOfDay(new Date(new Date(at).getTime() + 330 * 60_000).toISOString().slice(0, 10), start) : null;
}
export const yearName = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

/** Said of marks: "last year". */
export const saysLastYear = (message: string): boolean => /\b(?:last|previous|past|pichh?l[aei]) (?:academic |school )?(?:year|session|saal)\b|पिछल\S* (?:साल|वर्ष|सत्र)/i.test(message);

/** The exams of one year: `asked` when given, or the latest one that has marks. Undated exams are kept only when nothing is dated. */
export function ofOneYear<T extends DatedExam>(marked: T[], start: string, asked?: number): T[] {
  const years = marked.flatMap((e) => examYear(e, start) ?? []);
  const year = asked ?? (years.length ? Math.max(...years) : null);
  return year === null ? marked : marked.filter((e) => examYear(e, start) === year);
}
