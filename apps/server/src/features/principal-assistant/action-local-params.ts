// Reads an action's fields from the message without the model, for when the AI
// service is down or has no key. The preview is editable, so a field this can't
// read just keeps its safe default and the principal fills it in before sending.

import type { ZodType, z } from 'zod';
import { readSlots } from './nlu/slots';

const PERSON_FIELDS = ['teacherName', 'substituteName', 'studentName', 'candidateName', 'assigneeName'];
const TEXT_FIELDS = ['message', 'script', 'notes', 'note', 'agenda', 'reason', 'reviewNote'];

/** The words after "that / saying / about / ki / :" — what is to be said. */
export function spokenContent(message: string): string {
  const m = message.match(/(?:\bthat\b|\bsaying\b|\btelling (?:them|everyone)\b|\babout\b|\bregarding\b|\bki\b|\bke\s+(?:liye|baare me)\b|[:：]|कि\s)\s*(.+)$/i);
  const text = (m?.[1] ?? '').trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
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
    const named = message.match(/\b(?:event|holiday|function|programme|program)\s+(?:called\s+|named\s+|for\s+)?(.+?)\s+(?:on|at|from|for|this|next|tomorrow|today)\b/i)
      ?? message.match(/\b(?:create|add|schedule|plan)\s+(?:an?\s+)?(.+?)\s+(?:event|holiday|function)\b/i);
    const name = named?.[1]?.trim();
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
