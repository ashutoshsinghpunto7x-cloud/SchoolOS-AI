import { normalize, NormalizedText, DEVANAGARI_CHAR } from './normalize';
import { VOCAB, HONORIFICS } from './vocab';
import { detectConcepts } from './concepts';

// ── Zero-token slot reading ───────────────────────────────────────────────────
// Class, section, period, date, "top 5", "below 75%", subject, exam, admission /
// roll number, and likely person names — read with plain code. Only a name the
// school's records cannot confirm (or one written in Devanagari) ever needs a
// model to read it.

export interface Slots {
  className: string | null;
  section: string | null;
  subject: string | null;
  exam: string | null;
  secondExam: string | null;
  period: number | null;
  date: string | null;
  limit: number | null;
  order: 'top' | 'bottom' | null;
  threshold: number | null;
  admissionNo: string | null;
  rollNumber: string | null;
  /** Word sequences that look like a person's name (not yet checked against records). */
  nameCandidates: NameCandidate[];
  /** A Devanagari word that is not in the dictionary, i.e. very likely a name. */
  unknownDevanagari: boolean;
}

export interface NameCandidate {
  text: string;
  /** Written next to a teacher title ("Rahul sir", "Mrs Gupta"). */
  honorific: boolean;
}

const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' };
const PRE_PRIMARY = /^(lkg|ukg|nursery|prep|kg)$/i;

function classValue(v: string): string | null {
  const low = v.toLowerCase();
  if (/^\d{1,2}$/.test(low)) {
    const n = Number(low);
    return n >= 1 && n <= 12 ? String(n) : null;
  }
  if (ROMAN[low]) return ROMAN[low];
  if (PRE_PRIMARY.test(low)) return low.toUpperCase() === 'KG' ? 'KG' : low.toUpperCase().replace('NURSERY', 'Nursery');
  return null;
}

/** Section letters we accept; a stray "a" ("class 6 a lot") is only a section when written next to the number. */
const SECTION = '([a-h])';

function whitespaceBetweenSection(value: string, index: number): boolean {
  let i = index;
  while (i < value.length && /\s/.test(value[i]!)) i += 1;
  return i > index && i < value.length;
}

function readClass(n: NormalizedText): { className: string | null; section: string | null } {
  const t = n.text;
  const patterns: RegExp[] = [
    new RegExp(`\\bclass\\s*(\\d{1,2}|lkg|ukg|nursery|[ivx]{1,4})(?:st|nd|rd|th)?\\s*[-–]?\\s*${SECTION}?(?![a-z])`, 'i'),
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*[-–]?\\s*${SECTION}(?![a-z])`, 'i'),
    /\b(\d{1,2})(?:st|nd|rd|th)\s+(?:class|standard|std|grade)\b/i,
    /\b(?:std|standard|grade)\s*(\d{1,2})\b/i,
    /\b(lkg|ukg|nursery)\b/i,
  ];
  for (const re of patterns) {
    const m = re.exec(t);
    if (!m) continue;
    const before = t.slice(0, m.index);
    // "top 5 a…", "period 3 a" and times ("2 baje", "3 pm") are not classes.
    if (re !== patterns[0] && /\b(top|bottom|period|roll|no|number|limit)\s*$/i.test(before)) continue;
    // "5 a day" / "2 a week" are rates, not class 5-A.
    if (re === patterns[1] && /\s+a$/i.test(m[0]) && /^\s*(lot|few|day|week|month)\b/i.test(t.slice(m.index + m[0].length))) continue;
    const className = classValue(m[1]);
    if (!className) continue;
    let section = m[2] && /^[a-h]$/i.test(m[2]) ? m[2].toUpperCase() : null;
    // "class 6 section A" / "class 6 sec B" / "6 ka section C"
    if (!section) {
      let rest = t.slice(m.index + m[0].length).trimStart();
      const particle = /^(ka|ki)\b/i.exec(rest)?.[0];
      if (particle && whitespaceBetweenSection(rest, particle.length)) {
        rest = rest.slice(particle.length).trimStart();
      } else if (rest.startsWith(',')) {
        rest = rest.slice(1).trimStart();
      }
      const prefix = rest.toLowerCase().startsWith('section') ? 'section'
        : rest.toLowerCase().startsWith('sec') ? 'sec' : '';
      if (prefix) {
        rest = rest.slice(prefix.length).trimStart();
        if (rest.startsWith('-') || rest.startsWith('–')) rest = rest.slice(1).trimStart();
        const letter = rest[0]?.toUpperCase();
        if (letter && /^[A-H]$/.test(letter) && !/^[a-z]$/i.test(rest[1] ?? '')) section = letter;
      }
    }
    return { className, section };
  }
  return { className: null, section: null };
}

function readPeriod(t: string): number | null {
  const m = /\bperiod\s*(?:no\.?|number)?\s*(\d{1,2})\b/.exec(t)
    ?? /\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:number\s+)?period\b/.exec(t);
  return m ? Number(m[1]) : null;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0, ravivar: 0, monday: 1, somvar: 1, tuesday: 2, mangalvar: 2, wednesday: 3, budhvar: 3,
  thursday: 4, guruvar: 4, veervar: 4, friday: 5, shukravar: 5, shukrawar: 5, saturday: 6, shanivar: 6,
};
const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
  aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

const PAST_TENSE = /\b(aaya|aayi|aaye|aai|aye|aya|ayi|hua|hui|hue|tha|thi|the|gaya|gayi|gaye|kiya|liya|mila|mili|diya|came|was|were|did|went|happened|collected|paid)\b/;

function iso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function shift(today: string, days: number): string {
  return iso(new Date(Date.parse(`${today}T12:00:00Z`) + days * 86400000));
}

/** One day the message is about, or null. Ranges ("last month", "this week") are read by conversation-state's parseDateRange. */
export function readDate(t: string, today: string): string | null {
  if (/\b(day after tomorrow|parso)\b/.test(t)) return shift(today, PAST_TENSE.test(t) ? -2 : 2);
  if (/\btomorrow\b/.test(t)) return shift(today, 1);
  if (/\byesterday\b/.test(t)) return shift(today, -1);
  if (/\bkal\b/.test(t)) return shift(today, PAST_TENSE.test(t) ? -1 : 1);

  const base = new Date(`${today}T12:00:00Z`);
  const md = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\b(?:\s+(20\d{2})\b)?/.exec(t);
  const dm = /\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:\s+(20\d{2})\b)?/.exec(t);
  const pick = (day: number, month: number | undefined, said?: string) => {
    if (month === undefined || day < 1 || day > 31) return null;
    // 31 February is a slip of the tongue, not 3 March.
    if (day > new Date(Date.UTC(2024, month + 1, 0)).getUTCDate()) return null;
    if (said) return iso(new Date(Date.UTC(Number(said), month, day, 12)));
    let year = base.getUTCFullYear();
    const candidate = new Date(Date.UTC(year, month, day, 12));
    if (candidate.getTime() < base.getTime() - 86400000 * 180) year += 1; // "5 Jan" in December means next year
    return iso(new Date(Date.UTC(year, month, day, 12)));
  };
  if (md && MONTHS[md[2]] !== undefined) return pick(Number(md[1]), MONTHS[md[2]], md[3]);
  if (dm && MONTHS[dm[1]] !== undefined) return pick(Number(dm[2]), MONTHS[dm[1]], dm[3]);
  const tarikh = /\b(\d{1,2})\s*(?:tarikh|tareekh|date)\b/.exec(t);
  if (tarikh) {
    const day = Number(tarikh[1]);
    const month = day >= base.getUTCDate() ? base.getUTCMonth() : base.getUTCMonth() + 1;
    return iso(new Date(Date.UTC(base.getUTCFullYear(), month, day, 12)));
  }
  for (const [word, dow] of Object.entries(WEEKDAYS)) {
    if (new RegExp(`\\b${word}\\b`).test(t)) {
      const diff = (dow - base.getUTCDay() + 7) % 7;
      const isLast = new RegExp(`\\blast\\s+${word}\\b`).test(t);
      return shift(today, isLast ? (diff === 0 ? -7 : diff - 7) : diff);
    }
  }
  if (/\btoday\b|\bnow\b|\babhi\b/.test(t)) return today;
  return null;
}

const SUBJECTS: Array<[RegExp, string]> = [
  [/\bmaths?\b|\bmathematics\b/, 'Maths'], [/\bscience\b/, 'Science'], [/\benglish\b/, 'English'], [/\bhindi\b/, 'Hindi'],
  [/\bsst\b|\bsocial\s+(?:science|studies)\b/, 'SST'], [/\bcomputers?\b/, 'Computer'], [/\bsanskrit\b/, 'Sanskrit'],
  [/\bphysics\b/, 'Physics'], [/\bchemistry\b/, 'Chemistry'], [/\bbiology\b/, 'Biology'], [/\bevs\b/, 'EVS'],
  [/\bgk\b|\bgeneral\s+knowledge\b/, 'GK'], [/\bhistory\b(?!\s+(?:of|batao|dikhao))/, 'History'], [/\bgeography\b/, 'Geography'],
];

export const EXAM_RE = /\b(half[\s-]?yearly|annual|final|mid[\s-]?term|pre[\s-]?boards?|quarterly|unit\s*test\s*\d?|ut\s*\d|term\s*\d|periodic\s*test\s*\d?|pt\s*\d|mock\s*test)\b/g;

function titleCase(s: string): string {
  return s.replace(/[\s-]+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bUt\b/, 'Unit Test').replace(/\bPt\b/, 'Periodic Test');
}

/** Words that typically follow a name in Hinglish ("Riya ki fees", "Aman ko leave", "Rahul sir"). */
const AFTER_NAME = new Set(['ki', 'ka', 'ke', 'ko', 'ne', 'se', 'ji', 'sir', 'madam', 'mam', 'maam', 'teacher', 'of']);
/** Words that typically come right before a name ("details of Riya", "about student Aarav"). */
const BEFORE_NAME = new Set(['of', 'about', 'student', 'teacher', 'named', 'for', 'to', 'candidate', 'message', 'text', 'mark', 'select', 'tell', 'ask', 'is']);

/**
 * Name-like word runs: words outside the vocabulary. A capitalised run, or one next to a
 * teacher title, always counts; a lower-case run (voice input is often all lower case)
 * counts only when a Hinglish particle follows it or "of / about / student" comes before.
 */
function readNames(n: NormalizedText): NameCandidate[] {
  const out: NameCandidate[] = [];
  let run: string[] = [];
  let capitalised = false;
  let titleBefore = false;
  let startIdx = 0;
  const flush = (endIdx: number) => {
    if (run.length) {
      const next = n.rawTokens[endIdx]?.toLowerCase();
      const prev = n.rawTokens[startIdx - 1]?.toLowerCase();
      const honorific = titleBefore || (!!next && HONORIFICS.has(next));
      const anchored = (!!next && AFTER_NAME.has(next)) || (!!prev && BEFORE_NAME.has(prev));
      if (capitalised || honorific || anchored) out.push({ text: run.join(' '), honorific });
    }
    run = [];
    capitalised = false;
    titleBefore = false;
  };
  for (let i = 0; i < n.rawTokens.length; i++) {
    const rawTok = n.rawTokens[i];
    const low = rawTok.toLowerCase().replace(/'s$/, '');
    const canon = n.tokens[i];
    const isWord = /^[a-z][a-z'.]{1,}$/i.test(rawTok);
    // A word that carries a meaning the router understands ("analysis", "scorers") is never a name.
    const known = VOCAB.has(low) || VOCAB.has(canon) || canon !== rawTok.toLowerCase() || /\d/.test(rawTok) || detectConcepts(low).size > 0;
    if (isWord && !known && low.length >= 3) {
      if (!run.length) {
        startIdx = i;
        titleBefore = i > 0 && HONORIFICS.has(n.rawTokens[i - 1].toLowerCase()) && n.rawTokens[i - 1].toLowerCase() !== 'teacher';
      }
      run.push(rawTok.replace(/'s$/i, ''));
      if (/^[A-Z]/.test(rawTok)) capitalised = true;
      if (/'s$/i.test(rawTok)) { capitalised = true; flush(i + 1); }
      continue;
    }
    flush(i);
  }
  flush(n.rawTokens.length);
  return out;
}

export function readSlots(message: string | NormalizedText, today: string): Slots {
  const n = typeof message === 'string' ? normalize(message) : message;
  const t = n.text;
  const { className, section } = readClass(n);

  const exams = [...t.matchAll(EXAM_RE)].map((m) => titleCase(m[1]));
  const subject = SUBJECTS.find(([re]) => re.test(t))?.[1] ?? null;

  const limitMatch = /\b(?:top|bottom|best|worst|first|last)\s+(\d{1,2})\b/.exec(t) ?? /\b(\d{1,2})\s+(?:students|toppers|names|bachche)\b/.exec(t);
  const order: Slots['order'] = /\b(lowest|weakest|worst|bottom|least|kamzor|poorest)\b|\bsabse\s+kam\b|\bscored\s+lowest\b/.test(t)
    ? 'bottom'
    : /\b(top|toppers?|best|highest|first\s+rank|sabse\s+(?:acche|achhe|best|zyada))\b/.test(t) ? 'top' : null;
  const thresholdMatch = /\b(\d{1,3})\s*(?:%|percent|pratishat)/.exec(t) ?? /\b(?:below|under|less\s+than|neeche)\s+(\d{1,3})\b/.exec(t);

  const adm = /\b([A-Z]{2,8}-\d{2,4}-\d{2,6})\b/i.exec(n.raw);
  const roll = /\broll\s*(?:no\.?|number|num)?\s*(\d{1,4})\b/i.exec(t);

  const unknownDevanagari = n.tokens.some((tok, i) => DEVANAGARI_CHAR.test(tok) && tok === n.rawTokens[i] && tok.length >= 2);

  return {
    className,
    section,
    subject,
    exam: exams[0] ?? null,
    secondExam: exams.length > 1 && /\b(vs|versus|compare|compared|with|aur|se|and)\b/.test(t) ? exams[1] : null,
    period: readPeriod(t),
    date: readDate(t, today),
    limit: limitMatch ? Number(limitMatch[1]) : null,
    order,
    threshold: thresholdMatch && Number(thresholdMatch[1]) <= 100 ? Number(thresholdMatch[1]) : null,
    admissionNo: adm ? adm[1].toUpperCase() : null,
    rollNumber: roll ? roll[1] : null,
    nameCandidates: readNames(n),
    unknownDevanagari,
  };
}
