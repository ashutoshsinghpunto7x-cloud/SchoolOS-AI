// Reads an action's fields from the message without the model, for when the AI
// service is down or has no key. The preview is editable, so a field this can't
// read just keeps its safe default and the principal fills it in before sending.

import type { ZodType, z } from 'zod';
import { readSlots } from './nlu/slots';

const PERSON_FIELDS = ['teacherName', 'substituteName', 'studentName', 'candidateName', 'assigneeName'];
const TEXT_FIELDS = ['message', 'script', 'notes', 'note', 'agenda', 'reason', 'reviewNote'];

interface Word {
  value: string;
  start: number;
  end: number;
}

function isWordCharacter(char: string | undefined): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || char === '_';
}

function wordsIn(text: string): Word[] {
  const words: Word[] = [];
  let start = -1;
  for (let i = 0; i <= text.length; i += 1) {
    if (isWordCharacter(text[i])) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      words.push({ value: text.slice(start, i).toLowerCase(), start, end: i });
      start = -1;
    }
  }
  return words;
}

function skipWhitespace(text: string, from: number): number {
  let i = from;
  while (i < text.length && text[i].trim() === '') i += 1;
  return i;
}

function hasWhitespaceBetween(text: string, from: number, to: number): boolean {
  return to > from && skipWhitespace(text, from) === to;
}

function nextMatchingWordIndexes(words: Word[], matches: (word: Word) => boolean): number[] {
  const next = new Array<number>(words.length + 1).fill(-1);
  let match = -1;
  for (let i = words.length - 1; i >= 0; i -= 1) {
    if (matches(words[i])) match = i;
    next[i] = match;
  }
  return next;
}

/** The words after "that / saying / about / ki / :" — what is to be said. */
export function spokenContent(message: string): string {
  const words = wordsIn(message);
  let contentStart = -1;
  const consider = (end: number) => {
    const start = skipWhitespace(message, end);
    if (start < message.length && (contentStart < 0 || start < contentStart)) contentStart = start;
  };
  const singleWordMarkers = new Set(['that', 'saying', 'about', 'regarding', 'ki']);

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (singleWordMarkers.has(word.value)) consider(word.end);
    if (word.value === 'telling' && words[i + 1]
      && ['them', 'everyone'].includes(words[i + 1].value)
      && message.slice(word.end, words[i + 1].start) === ' ') {
      consider(words[i + 1].end);
    }
    if (word.value === 'ke' && words[i + 1]
      && hasWhitespaceBetween(message, word.end, words[i + 1].start)) {
      if (words[i + 1].value === 'liye') consider(words[i + 1].end);
      if (words[i + 1].value === 'baare' && words[i + 2]?.value === 'me'
        && hasWhitespaceBetween(message, words[i + 1].end, words[i + 2].start)) {
        consider(words[i + 2].end);
      }
    }
  }

  for (let i = 0; i < message.length; i += 1) {
    if (message[i] === ':' || message[i] === '：' || (message.startsWith('कि', i) && message[i + 2]?.trim() === '')) {
      consider(message[i] === ':' || message[i] === '：' ? i + 1 : i + 3);
    }
  }

  if (contentStart < 0) return '';
  let start = contentStart;
  let end = message.length;
  while (start < end && message[start].trim() === '') start += 1;
  while (end > start && message[end - 1].trim() === '') end -= 1;
  const quotes = new Set(['"', "'", '“', '”', '‘', '’']);
  while (start < end && quotes.has(message[start])) start += 1;
  while (end > start && quotes.has(message[end - 1])) end -= 1;
  while (start < end && message[start].trim() === '') start += 1;
  while (end > start && message[end - 1].trim() === '') end -= 1;
  const text = message.slice(start, end);
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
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
    const words = wordsIn(message);
    const eventNameStops = new Set(['on', 'at', 'from', 'for', 'this', 'next', 'tomorrow', 'today']);
    const nextEventNameStop = nextMatchingWordIndexes(words, (word) => eventNameStops.has(word.value)
      && message[word.start - 1]?.trim() === '');
    const nextEventKind = nextMatchingWordIndexes(words, (word) => ['event', 'holiday', 'function'].includes(word.value)
      && message[word.start - 1]?.trim() === '');
    let name: string | undefined;
    for (let i = 0; i < words.length && !name; i += 1) {
      if (!['event', 'holiday', 'function', 'programme', 'program'].includes(words[i].value)) continue;
      let next = skipWhitespace(message, words[i].end);
      if (next === words[i].end || !words[i + 1] || words[i + 1].start !== next) continue;
      let nameWordIndex = i + 1;
      if (['called', 'named', 'for'].includes(words[nameWordIndex].value)) {
        next = skipWhitespace(message, words[nameWordIndex].end);
        if (next === words[nameWordIndex].end || !words[nameWordIndex + 1]
          || words[nameWordIndex + 1].start !== next) continue;
        nameWordIndex += 1;
      }
      const nameStart = words[nameWordIndex].start;
      const stopIndex = nextEventNameStop[nameWordIndex + 1];
      if (stopIndex >= 0) {
        const candidate = message.slice(nameStart, words[stopIndex].start).trim();
        if (candidate) name = candidate;
      }
    }
    if (!name) {
      for (let i = 0; i < words.length && !name; i += 1) {
        if (!['create', 'add', 'schedule', 'plan'].includes(words[i].value)) continue;
        let next = skipWhitespace(message, words[i].end);
        if (next === words[i].end || !words[i + 1] || words[i + 1].start !== next) continue;
        let nameWordIndex = i + 1;
        if (words[nameWordIndex].value === 'a' || words[nameWordIndex].value === 'an') {
          next = skipWhitespace(message, words[nameWordIndex].end);
          if (next === words[nameWordIndex].end || !words[nameWordIndex + 1]
            || words[nameWordIndex + 1].start !== next) continue;
          nameWordIndex += 1;
        }
        const nameStart = words[nameWordIndex].start;
        const kindIndex = nextEventKind[nameWordIndex + 1];
        if (kindIndex >= 0) {
          const candidate = message.slice(nameStart, words[kindIndex].start).trim();
          if (candidate) name = candidate;
        }
      }
    }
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
