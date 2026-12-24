// Reads an action's fields from the message without the model, for when the AI
// service is down or has no key. The preview is editable, so a field this can't
// read just keeps its safe default and the principal fills it in before sending.

import type { ZodType, z } from 'zod';
import { readSlots } from './nlu/slots';

const PERSON_FIELDS = ['teacherName', 'substituteName', 'studentName', 'candidateName', 'assigneeName'];
const TEXT_FIELDS = ['message', 'script', 'notes', 'note', 'agenda', 'reason', 'reviewNote'];
const CONTENT_CUE = /(?:\bthat\b|\bsaying\b|\btelling (?:them|everyone)\b|\babout\b|\bregarding\b|\bki\b|\bke\s+(?:liye|baare me)\b|[:：]|कि\s)/i;
const CONTENT_QUOTES = new Set(['"', "'", '“', '”', '‘', '’']);

/** The words after "that / saying / about / ki / :" — what is to be said. */
export function spokenContent(message: string): string {
  const m = CONTENT_CUE.exec(message);
  if (!m) return '';
  let start = m.index + m[0].length;
  while (start < message.length && /\s/.test(message[start]!)) start += 1;
  let end = message.length;
  while (end > start && /\s/.test(message[end - 1]!)) end -= 1;
  for (let i = start; i < end; i += 1) {
    if (/[\r\n\u2028\u2029]/.test(message[i]!)) return '';
  }
  while (start < end && CONTENT_QUOTES.has(message[start]!)) start += 1;
  while (end > start && CONTENT_QUOTES.has(message[end - 1]!)) end -= 1;
  const text = message.slice(start, end).trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

interface MessageWord {
  value: string;
  start: number;
  end: number;
  line: number;
}

function isWordCharacter(value: string | undefined): boolean {
  return value !== undefined && /[a-z0-9_]/i.test(value);
}

function messageWords(message: string): MessageWord[] {
  const words: MessageWord[] = [];
  let previousEnd = 0;
  let line = 0;
  for (const match of message.matchAll(/[a-z]+/gi)) {
    const start = match.index!;
    if (/[\r\n\u2028\u2029]/.test(message.slice(previousEnd, start))) line += 1;
    const end = start + match[0].length;
    if (!isWordCharacter(message[start - 1]) && !isWordCharacter(message[end])) {
      words.push({ value: match[0].toLowerCase(), start, end, line });
    }
    previousEnd = end;
  }
  return words;
}

function skipWhitespace(message: string, start: number): number {
  let i = start;
  while (i < message.length && /\s/.test(message[i]!)) i += 1;
  return i;
}

function lineAfterGap(message: string, start: number, end: number, line: number): number {
  return line + (/[\r\n\u2028\u2029]/.test(message.slice(start, end)) ? 1 : 0);
}

function nextWordIndexes(message: string, words: MessageWord[], candidates: Set<string>): number[] {
  const next = new Array<number>(words.length).fill(-1);
  const nearestByLine = new Map<number, number>();
  for (let i = words.length - 1; i >= 0; i -= 1) {
    const word = words[i]!;
    if (candidates.has(word.value) && word.start > 0 && /\s/.test(message[word.start - 1]!)) {
      nearestByLine.set(word.line, i);
    }
    next[i] = nearestByLine.get(word.line) ?? -1;
  }
  return next;
}

function nextCueAfter(
  words: MessageWord[],
  nextCues: number[],
  start: number,
  line: number,
): number {
  let low = 0;
  let high = words.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (words[middle]!.start <= start) low = middle + 1;
    else high = middle;
  }
  if (low >= words.length || words[low]!.line !== line) return -1;
  const cue = nextCues[low]!;
  return cue >= 0 && words[cue]!.line === line ? cue : -1;
}

function namedEventTitle(message: string): string | undefined {
  const words = messageWords(message);
  const eventKinds = new Set(['event', 'holiday', 'function', 'programme', 'program']);
  const dateCues = new Set(['on', 'at', 'from', 'for', 'this', 'next', 'tomorrow', 'today']);
  const eventTypes = new Set(['event', 'holiday', 'function']);
  const nextDateCue = nextWordIndexes(message, words, dateCues);
  const nextEventType = nextWordIndexes(message, words, eventTypes);

  for (let i = 0; i < words.length; i += 1) {
    const kind = words[i]!;
    if (!eventKinds.has(kind.value)) continue;
    const titleStart = skipWhitespace(message, kind.end);
    if (titleStart === kind.end) continue;
    const titleLine = lineAfterGap(message, kind.end, titleStart, kind.line);
    const starts = [{ start: titleStart, line: titleLine }];
    const qualifier = words[i + 1];
    if (qualifier?.start === titleStart && ['called', 'named', 'for'].includes(qualifier.value)) {
      const afterQualifier = skipWhitespace(message, qualifier.end);
      if (afterQualifier > qualifier.end) {
        starts.unshift({
          start: afterQualifier,
          line: lineAfterGap(message, qualifier.end, afterQualifier, qualifier.line),
        });
      }
    }
    for (const start of starts) {
      const cue = nextCueAfter(words, nextDateCue, start.start, start.line);
      if (cue >= 0) return message.slice(start.start, words[cue]!.start).trim();
    }
  }

  const commands = new Set(['create', 'add', 'schedule', 'plan']);
  for (let i = 0; i < words.length; i += 1) {
    const command = words[i]!;
    if (!commands.has(command.value)) continue;
    const titleStart = skipWhitespace(message, command.end);
    if (titleStart === command.end) continue;
    const titleLine = lineAfterGap(message, command.end, titleStart, command.line);
    const starts = [{ start: titleStart, line: titleLine }];
    const article = words[i + 1];
    if (article?.start === titleStart && ['a', 'an'].includes(article.value)) {
      const afterArticle = skipWhitespace(message, article.end);
      if (afterArticle > article.end) {
        starts.unshift({
          start: afterArticle,
          line: lineAfterGap(message, article.end, afterArticle, article.line),
        });
      }
    }
    for (const start of starts) {
      const eventType = nextCueAfter(words, nextEventType, start.start, start.line);
      if (eventType >= 0) return message.slice(start.start, words[eventType]!.start).trim();
    }
  }
  return undefined;
}

function audienceCandidates(message: string, hasClass: boolean): string[] {
  const t = message.toLowerCase();
  const out: string[] = [];
  if (/\babsent\b|अनुपस्थित|गैरहाज़िर/.test(t)) out.push('absent_today', 'absent_students_parents');
  if (/\bparents?\b|guardians?|abhibhavak|अभिभावक|माता[- ]?पिता/.test(t)) out.push(hasClass ? 'class_parents' : 'all_parents');
  if (/\b(teachers?|staff|faculty)\b|शिक्षक/.test(t)) out.push('teachers');
  if (hasClass) out.push('class_parents');
  return out;
}

function readTime(message: string): string | null {
  const m = message.match(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|baje)\b/i) ?? message.match(/\bat\s+(\d{1,2})[:.](\d{2})\b/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = (m[3] ?? '').toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (ap === 'baje' && h >= 1 && h <= 6) h += 12; // "4 baje" at school means the afternoon
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/**
 * Best-effort params for `schema`. Every field it reads is checked against the
 * schema, and one it rejects is dropped (so the schema's default fills it).
 */
export function localActionParams<T>(message: string, schema: ZodType<T, z.ZodTypeDef, unknown>, today: string): T {
  const slots = readSlots(message, today);
  const content = spokenContent(message);
  const person = slots.nameCandidates[0]?.text;
  const time = readTime(message);
  const draft: Record<string, unknown> = {};

  if (slots.className) { draft.className = slots.className; draft.class = slots.className; }
  if (slots.section) draft.section = slots.section;
  if (slots.subject) draft.subject = slots.subject;
  if (slots.date) { draft.date = slots.date; draft.newDate = slots.date; draft.dueDate = slots.date; }
  if (slots.period) { draft.period = slots.period; draft.toPeriod = slots.period; }
  if (time) { draft.startTime = time; draft.newTime = time; }
  if (person) for (const f of PERSON_FIELDS) draft[f] = person;
  if (content) {
    for (const f of TEXT_FIELDS) draft[f] = content;
    draft.title = content.split(/\s+/).slice(0, 8).join(' ').replace(/[.,;!?]+$/, '');
  }
  // "create event annual day on 10 january" / "add holiday Lohri on 13 jan": the name between the kind and the date.
  if (!content) {
    const name = namedEventTitle(message);
    if (name && name.split(/\s+/).length <= 6) draft.title = name.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (/\bholiday\b|chutti|छुट्टी/i.test(message)) draft.eventType = 'holiday';
  else if (/\bptm\b|parent[\s-]+teacher/i.test(message)) draft.eventType = 'ptm';
  else if (/\bexam/i.test(message)) draft.eventType = 'examination';
  if (/\b(reject|decline|deny|refuse)\b|mana kar|nahi de|अस्वीकार/i.test(message)) draft.decision = 'reject';
  else if (/\b(approve|accept|grant|sanction)\b|manzoor|मंज़ूर|स्वीकार/i.test(message)) draft.decision = 'approve';

  const attempt = (d: Record<string, unknown>) => schema.safeParse(d);
  // The audience is an enum that differs per action: take the first one this action knows.
  for (const a of audienceCandidates(message, !!slots.className)) {
    if (attempt({ ...draft, audience: a }).success) { draft.audience = a; break; }
  }

  // Drop whatever the schema refuses (a key it doesn't have is ignored by zod), until it parses.
  for (let i = 0; i < 20; i += 1) {
    const r = attempt(draft);
    if (r.success) return r.data;
    const bad = new Set(r.error.issues.map((iss) => String(iss.path[0])));
    if (![...bad].some((k) => k in draft)) break;
    for (const k of bad) delete draft[k];
  }
  return schema.parse({});
}
