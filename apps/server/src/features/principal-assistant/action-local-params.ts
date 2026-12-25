// Reads an action's fields from the message without the model, for when the AI
// service is down or has no key. The preview is editable, so a field this can't
// read just keeps its safe default and the principal fills it in before sending.

import type { ZodType, z } from 'zod';
import { readSlots } from './nlu/slots';
import { readDecision, readReason } from './action-wording';

const PERSON_FIELDS = ['teacherName', 'substituteName', 'studentName', 'candidateName', 'assigneeName'];
const TEXT_FIELDS = ['message', 'script', 'notes', 'agenda', 'body'];
/** Why, not what: only filled from "because …", so "Anjali ki leave mat do" is never sent on as a note. */
const REASON_FIELDS = ['note', 'reason', 'reviewNote'];
/** "ki" means "that" only after a word like these; otherwise it is "'s" ("Anjali ki leave"). */
const BEFORE_THAT = new Set(['bhejo', 'bhej', 'bhejna', 'bhejiye', 'do', 'de', 'dena', 'dijiye', 'bolo', 'bol', 'bolna', 'batao', 'bata', 'batana', 'kaho', 'keh', 'kehna', 'likho', 'likh', 'karo', 'kar', 'karna', 'message', 'notice', 'reminder', 'whatsapp', 'hai']);
const CONTENT_QUOTES = new Set(['"', "'", '“', '”', '‘', '’']);

interface Word {
  value: string;
  start: number;
  end: number;
  line: number;
}

function isWordCharacter(char: string | undefined): boolean {
  if (!char) return false;
  const code = char.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || char === '_';
}

function wordsIn(text: string): Word[] {
  const words: Word[] = [];
  let start = -1;
  let previousEnd = 0;
  let line = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (isWordCharacter(text[i])) {
      if (start < 0) {
        if (/[\r\n\u2028\u2029]/.test(text.slice(previousEnd, i))) line += 1;
        start = i;
      }
    } else if (start >= 0) {
      words.push({ value: text.slice(start, i).toLowerCase(), start, end: i, line });
      previousEnd = i;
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
    if (singleWordMarkers.has(word.value) && (word.value !== 'ki' || BEFORE_THAT.has(words[i - 1]?.value ?? ''))) consider(word.end);
    if (word.value === 'telling' && words[i + 1]
      && ['them', 'everyone'].includes(words[i + 1].value)
      && hasWhitespaceBetween(message, word.end, words[i + 1].start)) {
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
    if ((message[i] === ':' && !(/\d/.test(message[i - 1] ?? '') && /\d/.test(message[i + 1] ?? ''))) || message[i] === '：') {
      consider(i + 1);
    } else if (message.startsWith('कि', i) && message[i + 2]?.trim() === '') {
      consider(i + 2);
    }
  }

  if (contentStart < 0) return '';
  let start = contentStart;
  let end = message.length;
  while (start < end && message[start].trim() === '') start += 1;
  while (end > start && message[end - 1].trim() === '') end -= 1;
  while (start < end && CONTENT_QUOTES.has(message[start])) start += 1;
  while (end > start && CONTENT_QUOTES.has(message[end - 1])) end -= 1;
  while (start < end && message[start].trim() === '') start += 1;
  while (end > start && message[end - 1].trim() === '') end -= 1;
  const text = message.slice(start, end);
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

function lineAfterGap(message: string, start: number, end: number, line: number): number {
  return line + (/[\r\n\u2028\u2029]/.test(message.slice(start, end)) ? 1 : 0);
}

function nextWordIndexes(message: string, words: Word[], candidates: Set<string>): number[] {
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
  words: Word[],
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
  const words = wordsIn(message);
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

/** The parents of a class were asked for, even when we could not read which one ("class 99", "class parents"). */
const CLASS_PARENTS = /\bclass\s+(?:parents?|\d)|\bparents?\s+of\s+(?:the\s+|a\s+|one\s+)?class\b|\bkaksha\b|(?:कक्षा|क्लास)/i;
const EVERY_PARENT = /\ball\s+(?:the\s+)?(?:parents|guardians)|\bevery\s+parent|\b(?:sabhi|saare|sab)\s+(?:parents|abhibhavak\w*)|(?:सभी|सारे|सब)\s+(?:पेरेंट्स|पैरेंट्स|अभिभावक)/i;

function audienceCandidates(message: string, hasClass: boolean): string[] {
  const t = message.toLowerCase();
  const out: string[] = [];
  if (/\babsent\b|अनुपस्थित|गैरहाज़िर/.test(t)) out.push('absent_today', 'absent_students_parents');
  if (/\bparents?\b|guardians?|abhibhavak|अभिभावक|माता[- ]?पिता|पेरेंट्स|पैरेंट्स/.test(t)) out.push(hasClass ? 'class_parents' : 'all_parents');
  if (/\b(teachers?|staff|faculty)\b|शिक्षक|टीचर/.test(t)) out.push('teachers');
  if (hasClass) out.push('class_parents');
  return out;
}

const HOUR_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  ek: '1', teen: '3', char: '4', chaar: '4', paanch: '5', panch: '5', chhe: '6', saat: '7', aath: '8', nau: '9', das: '10', gyarah: '11', barah: '12',
  'एक': '1', 'दो': '2', 'तीन': '3', 'चार': '4', 'पांच': '5', 'पाँच': '5', 'छह': '6', 'सात': '7', 'आठ': '8', 'नौ': '9', 'दस': '10', 'ग्यारह': '11', 'बारह': '12',
};
const MINUTE_WORDS: Record<string, string> = { fifteen: '15', thirty: '30', 'forty five': '45', 'forty-five': '45' };
const HOUR = Object.keys(HOUR_WORDS).join('|');

/** "at 10:30", "ten thirty", "4 baje", "सुबह दस बजे", "half past two" → HH:MM; null when no real time is given. */
export function readTime(message: string): string | null {
  const t = ` ${message.toLowerCase()} `
    .replace(/\b([ap])\.?\s?m\b\.?/g, '$1m').replace(/बजे/g, ' baje ').replace(/o['’]?\s?clock/g, ' baje ')
    .replace(new RegExp(`(?<=\\s)(${HOUR})(?=\\s+(?:baje|am|pm|fifteen|thirty|forty)\\b|\\s+baje)`, 'g'), (w) => HOUR_WORDS[w]!)
    .replace(new RegExp(`(?<=\\b(?:at|past|quarter to)\\s)(${HOUR})(?=\\s)`, 'g'), (w) => HOUR_WORDS[w]!)
    .replace(/(\d)\s(fifteen|thirty|forty[\s-]five)\b/g, (_, h: string, w: string) => `${h}:${MINUTE_WORDS[w.replace(/\s+/, ' ')]}`)
    .replace(/\bhalf past (\d{1,2})\b/g, '$1:30 baje').replace(/\bquarter past (\d{1,2})\b/g, '$1:15 baje')
    .replace(/\bquarter to (\d{1,2})\b/g, (_, h: string) => `${Number(h) - 1 || 12}:45 baje`);
  const m = /(?<!class |\d)(\d{1,2})(?:\s?[:.]\s?(\d{2})|\s(\d{2}))?\s*(am|pm|baje)(?![a-z])/.exec(t)
    ?? /(?<!\d)(\d{1,2}):(\d{2})()()(?!\d)/.exec(t) ?? /\bat\s+(\d{1,2})(?:\.(\d{2})|\s(\d{2}))?()(?=\s*[.,!?]?\s*$|\s+(?:in|for|on|about|with|tomorrow|today|regarding)\b)/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || m[3] || 0);
  const half = m[4];
  if (half === 'pm' || (half !== 'am' && /शाम|दोपहर|\b(?:shaam|sham|dopahar|evening|afternoon)\b/.test(t))) { if (h < 12) h += 12; }
  else if (half === 'am') { if (h === 12) h = 0; }
  else if (h >= 1 && h <= 6 && !/सुबह|\b(?:subah|morning)\b/.test(t)) h += 12; // "4 baje" at school means the afternoon
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** Words of a request that do not name the thing it is about. */
const COMMAND_WORDS = new Set((
  'please pls kindly ok okay yes no not dont don never can could you i we want to the a an this that it my our for of in on at from by with and is be was me sir madam mam maam ji '
  + 'approve approved accept grant sanction allow reject rejected decline deny refuse cancel cancelled call off move moved reschedule shift postpone prepone change pending waiting '
  + 'purchase purchases request requests expense expenses entry bill mock test tests paper question student students change profile edit details event date time new because '
  + 'ko ka ki ke par pe se kar karo kardo karna do de dena mat na nahi wala wali wale hai aage peeche tarikh baje am pm manzoor radd '
  + 'today tomorrow kal aaj parso next this monday tuesday wednesday thursday friday saturday sunday '
  + 'january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec'
).split(' '));

/** "reject the projector purchase" → "projector"; "move the PTM to 12 January" → "PTM". */
export function subjectOfRequest(message: string): string {
  const head = message.replace(/\b(?:because|kyunki|since)\b.*$|क्योंकि.*$/i, '').replace(/['’]s\b/g, '');
  return head.split(/[\s,.!?;:"“”()]+/)
    .filter((w) => w && !COMMAND_WORDS.has(w.toLowerCase().replace(/['’]/g, '')) && !/^\d{1,2}(?:st|nd|rd|th)?$|^\d{4}$/.test(w))
    .slice(0, 6).join(' ');
}

const STAFF_GROUPS: [RegExp, string][] = [
  [/^(?:all\s+(?:the\s+)?|sabhi\s+)?(?:teachers|staff)\b/i, 'teacher'], [/^(?:the\s+)?(?:reception(?:ist)?|front\s+(?:desk|office))\b/i, 'reception'], [/^(?:the\s+)?accountants?\b/i, 'accountant'],
];

/** "message Rahul sir to meet me", "Mrs Gupta ko bolo ki file laye" → who, and what to say. */
function staffMessage(message: string): Record<string, string> {
  const m = /^(?:please\s+|pls\s+)?(?:send\s+(?:a\s+)?(?:message|msg|text)\s+to|message|msg|text|tell|ask|inform)\s+(.{2,60}?)\s+(?:that|to|saying|about|:)\s*(.{2,})$/i.exec(message.trim())
    ?? /^(.{2,60}?)\s+ko\s+(?:bolo|bol\s+do|batao|bata\s+do|message\s+(?:bhejo|karo)|msg\s+karo|kaho)\s+(?:ki\s+)?(.{2,})$/i.exec(message.trim())
    ?? /^(.{2,60}?)\s+को\s+(?:बोलो|बता\s+दो|बताओ|कहो|(?:संदेश|मैसेज)\s+(?:भेजो|करो))\s+(?:कि\s+)?(.{2,})$/.exec(message.trim());
  if (!m) return {};
  const who = m[1].trim();
  const body = m[2].trim();
  const group = STAFF_GROUPS.find(([re]) => re.test(who))?.[1];
  return { ...(group ? { recipientGroup: group } : { recipientName: who }), body: body.charAt(0).toUpperCase() + body.slice(1) };
}

/**
 * Best-effort params for `schema`. Every field it reads is checked against the
 * schema, and one it rejects is dropped (so the schema's default fills it).
 */
export function localActionParams<T>(message: string, schema: ZodType<T, z.ZodTypeDef, unknown>, today: string): T {
  const content = spokenContent(message);
  const slots = readSlots(message, today);
  // "tell all parents that class 6 has a trip": the class is news, not the audience.
  const toEveryParent = EVERY_PARENT.test(message);
  if (toEveryParent) { slots.className = null; slots.section = null; }
  const person = slots.nameCandidates[0]?.text;
  const time = readTime(message);
  const draft: Record<string, unknown> = {};

  if (slots.className) { draft.className = slots.className; draft.class = slots.className; }
  if (slots.section) draft.section = slots.section;
  if (slots.subject) draft.subject = slots.subject;
  if (slots.date) { draft.date = slots.date; draft.newDate = slots.date; draft.dueDate = slots.date; }
  if (slots.period) { draft.period = slots.period; draft.toPeriod = slots.period; }
  if (time) { draft.startTime = time; draft.newTime = time; }
  if (person) for (const f of [...PERSON_FIELDS, 'recipientName']) draft[f] = person;
  Object.assign(draft, staffMessage(message));
  const subject = subjectOfRequest(message);
  if (subject) { draft.query = subject; draft.titleQuery = subject; }
  if (/\bcancel\w*\b|\bcall\s+off\b|\bradd\b|रद्द|कैंसिल/i.test(message)) draft.operation = 'cancel';
  if (/\b(?:clear|empty|remove|khali)\b|खाली/i.test(message)) draft.clear = true;
  const why = readReason(message);
  if (why) for (const f of REASON_FIELDS) draft[f] = why;
  if (content) {
    for (const f of TEXT_FIELDS) if (!(f === 'body' && draft.body)) draft[f] = content;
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
  const decision = readDecision(message);
  if (/\b(?:select|shortlist|hire)\b/i.test(message)) draft.decision = decision === 'reject' ? 'reject' : 'select';
  else if (/\b(?:hold|wait)\b/i.test(message)) draft.decision = 'hold';
  else if (decision) draft.decision = decision;

  const attempt = (d: Record<string, unknown>) => schema.safeParse(d);
  // The audience is an enum that differs per action: take the first one this action knows.
  for (const a of audienceCandidates(message, !!slots.className || (!toEveryParent && CLASS_PARENTS.test(message)))) {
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
