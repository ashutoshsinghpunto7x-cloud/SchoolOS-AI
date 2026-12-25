import mongoose from 'mongoose';
import { Student } from '../../students/student.model';
import { Teacher } from '../../teachers/teacher.model';
import { logger } from '../../../lib/logger';
import type { NameCandidate } from './slots';
import { VOCAB } from './vocab';
import { normalize, DEVANAGARI_CHAR } from './normalize';
import { isKnownHindiWord, matchName } from './reply-language';

// ── Per-school name index ─────────────────────────────────────────────────────
// Confirms "Riya Sharma" / "Gupta madam" against the school's own students and
// teachers, so reading a name never needs a model call. Cached for ten minutes;
// a school with a few thousand students is a few hundred KB of memory.

interface Entry { fullName: string; tokens: string[]; kind: 'student' | 'teacher' }
interface SchoolIndex { at: number; entries: Entry[] }

const TTL_MS = 10 * 60_000;
const cache = new Map<string, SchoolIndex>();
const inflight = new Map<string, Promise<SchoolIndex | null>>();

const tokenize = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 2);

async function load(schoolId: string): Promise<SchoolIndex | null> {
  // Without a live connection mongoose would buffer the query for 10s; never wait on that.
  if (mongoose.connection.readyState !== 1) return null;
  const hit = cache.get(schoolId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  const running = inflight.get(schoolId);
  if (running) return running;

  const p = (async () => {
    try {
      const [students, teachers] = await Promise.all([
        Student.find({ schoolId, isDeleted: false }).select('fullName').lean<{ fullName: string }[]>(),
        Teacher.find({ schoolId, isDeleted: false }).select('fullName').lean<{ fullName: string }[]>(),
      ]);
      const entries: Entry[] = [
        ...students.map((s) => ({ fullName: s.fullName, tokens: tokenize(s.fullName), kind: 'student' as const })),
        ...teachers.map((t) => ({ fullName: t.fullName, tokens: tokenize(t.fullName), kind: 'teacher' as const })),
      ];
      const index = { at: Date.now(), entries };
      cache.set(schoolId, index);
      return index;
    } catch (err) {
      logger.warn('[NameIndex] Could not load names', { schoolId, err: (err as Error).message });
      return null;
    } finally {
      inflight.delete(schoolId);
    }
  })();
  inflight.set(schoolId, p);
  return p;
}

/** Edit distance ≤ 1 (one typo) for words of 5+ letters; exact match for shorter ones. */
function close(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export interface ResolvedNames {
  studentName: string | null;
  teacherName: string | null;
  /** True when the index was available, so "no match" really means "no such person". */
  checked: boolean;
}

/**
 * Picks the student / teacher a name candidate refers to. One exact person → their full
 * name (so the lookup is precise); several people → the name as written (so the lookup
 * can ask "which one?"); nobody → the name as written, marked unconfirmed.
 */
export async function resolveNames(schoolId: string, candidates: NameCandidate[]): Promise<ResolvedNames> {
  if (!candidates.length) return { studentName: null, teacherName: null, checked: false };
  const index = await load(schoolId);
  const first = candidates[0];
  if (!index) {
    return first.honorific
      ? { studentName: null, teacherName: first.text, checked: false }
      : { studentName: first.text, teacherName: null, checked: false };
  }

  let studentName: string | null = null;
  let teacherName: string | null = null;
  for (const cand of candidates) {
    const words = tokenize(cand.text);
    if (!words.length) continue;
    const matches = index.entries.filter((e) => words.every((w) => e.tokens.some((t) => close(w, t))));
    const teachers = matches.filter((m) => m.kind === 'teacher');
    const students = matches.filter((m) => m.kind === 'student');
    const pick = (list: Entry[]) => (list.length === 1 ? list[0].fullName : cand.text);
    // One letter apart is often another child (Rohan / Rehan, Akshat / Akshay). Such a name stays as it
    // was typed, and the student lookup asks "did you mean…?".
    const asTyped = (e: Entry) => words.every((w) => e.tokens.includes(w));
    if (cand.honorific || (teachers.length && !students.length)) {
      teacherName ??= teachers.length ? pick(teachers) : cand.text;
    } else if (students.length) {
      const same = students.filter(asTyped);
      studentName ??= same.length ? pick(same) : cand.text;
    } else {
      studentName ??= cand.text;
    }
  }
  return { studentName, teacherName, checked: true };
}

/** Students whose name differs from the words typed by at most one letter per word, for "did you mean…?". */
export async function namesOneLetterAway(schoolId: string, words: string[]): Promise<string[]> {
  const typed = words.flatMap(tokenize);
  const index = typed.length ? await load(schoolId) : null;
  if (!index) return [];
  return [...new Set(index.entries.filter((e) => e.kind === 'student' && typed.every((w) => e.tokens.some((t) => close(w, t)))).map((e) => e.fullName))].slice(0, 8);
}

/** "akshay fees" → "Akshay fees": a lone lower-case word is only read as a name once it is capitalised. */
export async function capitaliseKnownNames(schoolId: string, message: string): Promise<string> {
  const index = await load(schoolId);
  if (!index) return message;
  const known = new Set(index.entries.flatMap((e) => e.tokens));
  return message.replace(/\b[a-z]{4,}\b/g, (w) => (known.has(w) && !VOCAB.has(w) ? w[0].toUpperCase() + w.slice(1) : w));
}

/** A message to send on is passed along word for word, so nothing in it may be rewritten. */
const CARRIES_TEXT = /संदेश|मैसेज|सूचना|नोटिस|भेज/;

/** "अक्षय शर्मा की फीस" → "Akshay Sharma की फीस", using the names in the school's own records. */
export async function namesInEnglishLetters(schoolId: string, message: string): Promise<string> {
  if (!DEVANAGARI_CHAR.test(message) || CARRIES_TEXT.test(message)) return message;
  const n = normalize(message);
  const unknown = n.rawTokens.filter((w, i) => DEVANAGARI_CHAR.test(w) && n.tokens[i] === w && !isKnownHindiWord(w));
  if (!unknown.length) return message;
  const index = await load(schoolId);
  if (!index) return message;
  const known = new Set(index.entries.flatMap((e) => e.tokens));
  let out = message;
  for (const w of unknown) {
    const name = matchName(w, known);
    if (name) out = out.replace(w, name[0].toUpperCase() + name.slice(1));
  }
  return out;
}

/** Test hook. */
export function clearNameIndex(): void {
  cache.clear();
}
