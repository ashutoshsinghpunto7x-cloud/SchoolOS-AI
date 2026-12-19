/**
 * Turns the assistant's plain-text answer into display blocks.
 *
 * The server only ever sends text, so everything here is a faithful re-layout of that text: no value is
 * computed, guessed or filled in. Anything we cannot confidently structure stays a paragraph or bullet list.
 */

export type ReplyKind = 'attendance' | 'fees' | 'timetable' | 'student' | 'general';

export interface ReplyRow {
  name: string;
  /** Text in brackets after the name, e.g. a class and section. */
  meta?: string;
  value: string;
}

export type ReplyBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'rows'; rows: ReplyRow[] };

export interface ParsedReply {
  kind: ReplyKind;
  blocks: ReplyBlock[];
  /** True when the text contains a list/table worth a structured card; false = ordinary chat bubble. */
  structured: boolean;
}

const BULLET = /^\s*(?:[-•*●▪]|\d{1,2}[.)])\s+(.+)$/;
const ALL_CAPS_HEADING = /^[A-Z][A-Z0-9 &/'’-]{2,}:?$/;
/** "Name (meta) — value", "Name: value", "Name - value". Name stays short so full sentences never match. */
// A colon between two digits is a clock time ("8:52 am"), not a label separator.
const ROW = /^(.{1,70}?)\s*(?:\(([^)]{1,40})\))?\s*(?:(?<!\d):|:(?!\d)|[—–]|\s-\s)\s*(.+)$/;

const ATTENDANCE_WORDS = /attendance|absent|present|late\b|hazir|haazir|उपस्थित|अनुपस्थित|गैरहाज़िर|गैरहाजिर/i;
const FEE_WORDS = /\bfees?\b|defaulter|dues?\b|pending amount|collection|collected|₹|फीस|बकाया/i;
const TIMETABLE_WORDS = /timetable|time table|schedule|period|substitut|टाइमटेबल|पीरियड/i;
const STUDENT_WORDS = /\bstudent\b|marks|admission|roll\s?(?:no|number)|guardian|parent|छात्र/i;

/** The principal's own to-do list / reminders: never badge it as fees or attendance. */
const TASK_WORDS = /\b(my tasks?|to ?do|my list|reminders?|remind me|what'?s next)\b/i;

export function detectKind(reply: string, query?: string): ReplyKind {
  if (query && TASK_WORDS.test(query)) return 'general';
  // The question is the strongest signal; the answer text is the fallback.
  for (const source of [query ?? '', reply]) {
    if (!source) continue;
    if (TIMETABLE_WORDS.test(source)) return 'timetable';
    if (FEE_WORDS.test(source)) return 'fees';
    if (ATTENDANCE_WORDS.test(source)) return 'attendance';
    if (STUDENT_WORDS.test(source)) return 'student';
  }
  return 'general';
}

function clean(line: string): string {
  return line
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/, '')
    .replace(/`/g, '')
    .trim();
}

function parseRow(item: string): ReplyRow | null {
  const m = item.match(ROW);
  if (!m) return null;
  const name = m[1].trim();
  // A real name/label is short; a sentence with a colon in it is not.
  // Only the person/label part ("Om Chauhan") must be short; class/section details after commas may run on.
  if (!name || name.split(/\s*,\s*/)[0].split(/\s+/).length > 6 || name.split(/\s+/).length > 12 || /[.!?]$/.test(name)) return null;
  const value = m[3].trim();
  if (!value) return null;
  // "Om Chauhan, Class 6 A, Attendance" → name "Om Chauhan", meta "Class 6 A · Attendance".
  const parts = name.split(/\s*,\s*/).filter(Boolean);
  const metaParts = [...parts.slice(1), m[2]?.trim()].filter((p): p is string => !!p);
  return { name: parts[0] ?? name, meta: metaParts.length ? metaParts.join(' · ') : undefined, value };
}

function buildBulletBlock(items: string[]): ReplyBlock {
  const rows = items.map(parseRow);
  const parsed = rows.filter((r): r is ReplyRow => r !== null);
  if (items.length >= 2 && parsed.length === items.length) return { type: 'rows', rows: parsed };
  // One odd line (e.g. an answer cut off mid-sentence) must not turn a whole table into bullets.
  if (items.length >= 4 && parsed.length / items.length >= 0.8) {
    return { type: 'rows', rows: rows.map((r, i) => r ?? { name: items[i], value: '' }) };
  }
  return { type: 'list', items };
}

export function parseReply(raw: string, query?: string): ParsedReply {
  const kind = detectKind(raw, query);
  const lines = raw.replace(/\r/g, '').split('\n').map(clean);
  const blocks: ReplyBlock[] = [];

  let bullets: string[] = [];
  let kvRows: ReplyRow[] = [];
  let kvRaw: string[] = [];
  const flushBullets = () => {
    if (bullets.length) blocks.push(buildBulletBlock(bullets));
    bullets = [];
  };
  const flushKv = () => {
    if (kvRows.length >= 2) blocks.push({ type: 'rows', rows: kvRows });
    else if (kvRows.length === 1) blocks.push({ type: 'paragraph', text: kvRaw[0] });
    kvRows = [];
    kvRaw = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) {
      flushBullets();
      flushKv();
      continue;
    }
    const bullet = line.match(BULLET);
    if (bullet) {
      flushKv();
      bullets.push(bullet[1].trim());
      continue;
    }
    flushBullets();

    const next = lines.slice(i + 1).find((l) => l.length > 0) ?? '';
    const nextIsStructure = BULLET.test(next) || (ROW.test(next) && parseRow(next) !== null);
    const isHeading =
      (ALL_CAPS_HEADING.test(line) && line.length <= 40) ||
      // A short label like "Defaulters:" — not a lead sentence such as "There are 101 students …:".
      (line.endsWith(':') && line.length <= 60 && nextIsStructure && line.split(/\s+/).length <= 5 && !/[.\d]/.test(line));
    if (isHeading) {
      flushKv();
      blocks.push({ type: 'heading', text: line.replace(/:$/, '') });
      continue;
    }

    // "Label: value" lines that sit together become a small table.
    const row = parseRow(line);
    if (row && line.length <= 120) {
      kvRows.push(row);
      kvRaw.push(line);
      continue;
    }
    flushKv();
    blocks.push({ type: 'paragraph', text: line });
  }
  flushBullets();
  flushKv();

  const structured = blocks.some((b) => b.type === 'rows' || (b.type === 'list' && b.items.length >= 3));
  return { kind, blocks, structured };
}

// ── Value formatting ────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-28" → "28 Nov 2026" so dates read the same everywhere. */
export function formatDates(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (whole, y: string, m: string, d: string) => {
    const month = MONTHS[Number(m) - 1];
    return month ? `${Number(d)} ${month} ${y}` : whole;
  });
}

export type Segment = { text: string; tone?: 'percent' | 'money' };

const HIGHLIGHT = /(₹\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?%)/g;

/** Splits text into plain and highlighted (percent / rupee) segments. */
export function segment(text: string): Segment[] {
  const out: Segment[] = [];
  formatDates(text)
    .split(HIGHLIGHT)
    .forEach((part, i) => {
      if (!part) return;
      if (i % 2 === 1) out.push({ text: part, tone: part.includes('₹') ? 'money' : 'percent' });
      else out.push({ text: part });
    });
  return out;
}

export function percentOf(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s?%/);
  return m ? Number(m[1]) : null;
}

export function amountOf(text: string): number | null {
  const m = text.match(/₹\s?(\d[\d,]*(?:\.\d+)?)/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
}
