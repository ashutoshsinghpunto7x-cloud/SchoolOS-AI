import { openaiProvider } from '../ai/providers/llm/openai.provider';
import { recordUsage } from './intent-router';
import { attendanceRepository } from '../attendance/attendance.repository';
import { AuthContext } from '../../lib/auth-context';
import { readSlots } from './nlu/slots';
import { resolveNames } from './nlu/name-index';

// ── One shared parameter extractor for every name/class/date-aware question ──
// Principals ask in English, Hindi and Hinglish ("5th B ke top 5 bachche",
// "Mrs Sharma kal free hai?"). Plain code reads class, section, period, date,
// "top 5", "below 75%", subject and exam (nlu/slots.ts) and the school's own
// records confirm names (nlu/name-index.ts). A model is asked ONLY when a name is
// written in Devanagari and the records could not place it (it has to be
// transliterated) — every other question costs zero tokens here.

export interface QueryParams {
  studentName: string | null;
  teacherName: string | null;
  className: string | null;
  section: string | null;
  subject: string | null;
  exam: string | null;
  secondExam: string | null;
  period: number | null;
  date: string | null; // YYYY-MM-DD, resolved from today/tomorrow/etc.
  limit: number | null;
  order: 'top' | 'bottom' | null;
  threshold: number | null;
}

const EMPTY: QueryParams = {
  studentName: null, teacherName: null, className: null, section: null, subject: null, exam: null,
  secondExam: null, period: null, date: null, limit: null, order: null, threshold: null,
};

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

// The service extracts filters once to update conversation state and the data
// fetchers extract them again for the same text — memoise per school+message
// for a minute so that is one model call, not two.
const PARAM_CACHE_TTL_MS = 60_000;
const paramCache = new Map<string, { at: number; value: QueryParams }>();

export async function extractQueryParams(message: string, ctx: AuthContext): Promise<QueryParams> {
  const key = `${ctx.schoolId}|${message}`;
  const hit = paramCache.get(key);
  if (hit && Date.now() - hit.at < PARAM_CACHE_TTL_MS) return { ...hit.value };
  const value = await extractQueryParamsUncached(message, ctx);
  rememberParams(key, value);
  return { ...value };
}

function rememberParams(key: string, value: QueryParams): void {
  if (paramCache.size > 300) paramCache.clear();
  paramCache.set(key, { at: Date.now(), value });
}

/**
 * Stores names the Tier 1 routing call already read, so the data fetchers that call
 * extractQueryParams for the same message do not pay for a second model call.
 */
export async function seedQueryParamNames(
  message: string,
  ctx: AuthContext,
  names: { studentName?: string | null; teacherName?: string | null },
): Promise<void> {
  if (!names.studentName && !names.teacherName) return;
  const local = await readLocally(message, ctx);
  rememberParams(`${ctx.schoolId}|${message}`, {
    ...local,
    studentName: names.studentName ?? local.studentName,
    teacherName: names.teacherName ?? local.teacherName,
  });
}

/** Everything plain code can read, with names confirmed against the school's records. */
async function readLocally(message: string, ctx: AuthContext): Promise<QueryParams & { needsModelForName: boolean }> {
  const slots = readSlots(message, attendanceRepository.todayString());
  const names = await resolveNames(ctx.schoolId, slots.nameCandidates);
  return {
    ...EMPTY,
    studentName: names.studentName,
    teacherName: names.teacherName,
    className: slots.className,
    section: slots.section,
    subject: slots.subject,
    exam: slots.exam,
    secondExam: slots.secondExam,
    period: slots.period,
    date: slots.date,
    limit: slots.limit,
    order: slots.order,
    threshold: slots.threshold,
    needsModelForName: slots.unknownDevanagari && !names.studentName && !names.teacherName,
  };
}

async function extractQueryParamsUncached(message: string, ctx: AuthContext): Promise<QueryParams> {
  const { needsModelForName, ...local } = await readLocally(message, ctx);
  if (!needsModelForName || !openaiProvider.isAvailable()) return local;
  try {
    const fromModel = await extractWithModel(message, ctx);
    // Code is exact about class / period / dates; the model is only trusted for the name it transliterated.
    return { ...local, studentName: fromModel.studentName ?? local.studentName, teacherName: fromModel.teacherName ?? local.teacherName };
  } catch {
    return local;
  }
}

/** Only for a Devanagari name: a short, names-only extraction. */
async function extractWithModel(message: string, ctx: AuthContext): Promise<QueryParams> {
  const today = attendanceRepository.todayString();
  const result = await openaiProvider.complete({
    systemPrompt:
      'Find the person named in a school Principal\'s message (Hindi, Hinglish or English). Write the name in English letters ' +
      '("आशुतोष सिंह" → "Ashutosh Singh"), without titles. A name next to sir/madam/ji/मैडम/सर is a teacher. ' +
      `Today is ${today}. Reply ONLY with JSON {"studentName": string|null, "teacherName": string|null}.`,
    userPrompt: message,
    temperature: 0,
    maxTokens: 40,
    jsonResponse: true,
  });
  recordUsage(result, ctx.schoolId);

  try {
    const p = JSON.parse(result.content) as Record<string, unknown>;
    return { ...EMPTY, studentName: str(p.studentName), teacherName: str(p.teacherName) };
  } catch {
    return { ...EMPTY };
  }
}

export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 1 = Monday … 6 = Saturday (the Timetable convention); 0 = Sunday, i.e. no school. */
export function dayOfWeekFor(dateISO: string): number {
  return new Date(`${dateISO}T12:00:00`).getDay();
}

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T12:00:00`);
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const clampLimit = (n: number | null, fallback: number, max = 50): number =>
  Math.max(1, Math.min(max, Math.round(n ?? fallback)));
