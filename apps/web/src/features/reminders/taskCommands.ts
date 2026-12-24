// Assistant commands for the principal's own to-do list and reminders, handled
// in the browser (the list lives on this device). Typed or spoken:
//   "add task call the transport vendor"            "remind me to call Mr Gupta at 3:30 pm"
//   "remind me in 20 minutes to check the canteen"  "I have a meeting with parents at 4"
//   "what are my tasks" / "what's next"              "mark call Mr Gupta done"
//   "move the parents meeting to 5 pm"               "postpone it by 10 minutes"
//   "rename call vendor to call bus vendor"           "delete the canteen task" / "undo"
//   "cancel the reminder for parents meeting"        "clear completed tasks"
//   "remind the class teacher of 5A to take attendance" (asks before sending)
// Anything that isn't clearly about these returns null and goes to the normal assistant.

import { localDateString } from '@/lib/date';
import { attendanceApi } from '@/features/attendance/api/attendance.api';
import { formatTime12, hm } from './reminders.storage';
import {
  TASK_LEAD_MINUTES, addTask, deleteTask, loadTasks, restoreTask, tasksForToday, updateTask, getAutoTodos, tickAutoTodo,
  type PersonalTask,
} from './tasks.storage';

export interface LocalReply {
  reply: string;
  quickReplies?: string[];
}

// ── Time parsing ──────────────────────────────────────────────────────────────

const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, fortyfive: 45, sixty: 60,
};
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export interface When {
  date: string;
  time: string;
  /** The words that said the time, so they can be taken out of the task title. */
  spans: string[];
  /** The time asked for had already passed today, so it was put on tomorrow. */
  rolled?: boolean;
  explicitDate?: boolean;
}

const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Finds "at 3:30 pm", "in 20 minutes", "tomorrow at 10", "on Monday 9 am", "noon", "4 baje". */
export function parseWhen(text: string, now = new Date()): When | null {
  const t = text.toLowerCase().replace(/(\d)\s*\.\s*(\d{2})\b/g, '$1:$2').replace(/\b([ap])\.\s?m\.?/g, '$1m');
  const spans: string[] = [];

  // Relative: "in 20 minutes", "in half an hour", "in an hour and a half", "after 10 mins"
  const rel = t.match(/\b(?:in|after)\s+(half an? hour|an? hour and a half|\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty five|forty|sixty)\s*(minutes?|mins?|hours?|hrs?)?\b/);
  if (rel && (rel[2] || /half|hour/.test(rel[1]))) {
    let mins: number;
    if (/^half an? hour$/.test(rel[1])) mins = 30;
    else if (/hour and a half/.test(rel[1])) mins = 90;
    else {
      const n = /^\d+$/.test(rel[1]) ? Number(rel[1]) : NUM_WORDS[rel[1]] ?? NaN;
      mins = /^h/.test(rel[2] ?? '') ? n * 60 : n;
    }
    if (Number.isFinite(mins) && mins > 0 && mins <= 24 * 60) {
      const at = new Date(now.getTime() + mins * 60_000);
      return { date: localDateString(at), time: hm(at), spans: [rel[0]] };
    }
  }

  // Day
  let day = new Date(now);
  let explicitDate = false;
  const tomorrow = t.match(/\b(tomorrow|tmrw|kal)\b/);
  const dayAfter = t.match(/\bday after tomorrow\b/);
  const weekday = t.match(/\b(?:on\s+|next\s+|this\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  const todayWord = t.match(/\b(today|aaj)\b/);
  if (dayAfter) { day = addDays(now, 2); spans.push(dayAfter[0]); explicitDate = true; }
  else if (tomorrow) { day = addDays(now, 1); spans.push(tomorrow[0]); explicitDate = true; }
  else if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[1]);
    let diff = (target - now.getDay() + 7) % 7;
    if (diff === 0 && /next/.test(weekday[0])) diff = 7;
    day = addDays(now, diff);
    spans.push(weekday[0]);
    explicitDate = true;
  } else if (todayWord) { spans.push(todayWord[0]); explicitDate = true; }

  // Clock time
  let h: number | null = null;
  let m = 0;
  let meridiem: 'am' | 'pm' | null = null;
  const noon = t.match(/\b(?:at\s+)?(noon|midday|lunch ?time)\b/);
  const clock =
    t.match(/\b(?:at|by|for|around|@)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/) ??
    t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) ??
    t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(?:o'?clock\b|baje\b|बजे)/) ??
    t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (noon) { h = 12; spans.push(noon[0]); }
  else if (clock) {
    h = Number(clock[1]);
    m = clock[2] ? Number(clock[2]) : 0;
    meridiem = (clock[3] as 'am' | 'pm' | undefined) ?? null;
    spans.push(clock[0]);
    const part = t.match(/\b(?:in the\s+)?(morning|evening|afternoon|tonight|night)\b/);
    if (part) { spans.push(part[0]); if (!meridiem) meridiem = part[1] === 'morning' ? 'am' : 'pm'; }
  }
  if (h === null) return null;
  if (h > 23 || m > 59) return null;
  if (meridiem === 'pm' && h < 12) h += 12;
  if (meridiem === 'am' && h === 12) h = 0;
  // No am/pm: school hours. 1–6 is afternoon, 7–11 morning.
  if (!meridiem && h >= 1 && h <= 6) h += 12;

  const time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  let date = localDateString(day);
  let rolled = false;
  if (!explicitDate && new Date(`${date}T${time}:00`).getTime() <= now.getTime()) {
    date = localDateString(addDays(now, 1));
    rolled = true;
  }
  return { date, time, spans, rolled, explicitDate };
}

/** Like parseWhen, but a bare "4" or "4:30" (an answer to "what time?") counts as a time too. */
export function parseTimeAnswer(text: string, now = new Date()): When | null {
  const w = parseWhen(text, now);
  if (w) return w;
  if (/^\s*\d{1,2}(?::\d{2})?\s*$/.test(text)) {
    const at = parseWhen(`at ${text.trim()}`, now);
    if (at) return { ...at, spans: [text.trim()] };
  }
  return null;
}

export function describeWhen(w: Pick<When, 'date' | 'time'>, now = new Date()): string {
  const today = localDateString(now);
  const tomorrow = localDateString(addDays(now, 1));
  const at = formatTime12(w.time);
  if (w.date === today) return `today at ${at}`;
  if (w.date === tomorrow) return `tomorrow at ${at}`;
  const d = new Date(`${w.date}T00:00:00`);
  return `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })} at ${at}`;
}

// ── Text helpers ──────────────────────────────────────────────────────────────

const STOP = new Set(['the', 'a', 'an', 'my', 'task', 'tasks', 'reminder', 'to', 'for', 'about', 'of', 'with', 'and', 'on', 'in', 'at', 'is', 'it', 'that', 'this', 'do', 'list', 'item']);
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);
const keyWords = (s: string) => words(s).filter((w) => !STOP.has(w));

function cleanup(text: string): string {
  return text
    .trim()
    .replace(/^(hey|hi|ok|okay)\s+(assistant|buddy)?[,\s]*/i, '')
    .replace(/^(please|kindly|can you|could you|would you|will you)\s+/i, '')
    .replace(/\s+(please|for me|thanks|thank you)$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

function stripSpans(text: string, spans: string[]): string {
  let out = ` ${text} `;
  for (const s of spans) {
    const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\s${esc}(?=\\s|[,.!?]|$)`, 'i'), ' ');
  }
  return out.replace(/\s{2,}/g, ' ').replace(/\s+[,.]\s*/g, ' ').trim();
}

function tidyTitle(raw: string): string {
  const t = raw
    .replace(/^(to|about|that|of|for|i need to|i have to|i must)\s+/i, '')
    .replace(/\s+(at|on|by|for|in)$/i, '')
    .replace(/^(a|the)\s+task\s+/i, '')
    .trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ── Finding a task the person means ───────────────────────────────────────────

type Match = { kind: 'task'; task: PersonalTask } | { kind: 'auto'; id: string; label: string };

function candidates(): Match[] {
  const mine = tasksForToday(loadTasks()).map((task) => ({ kind: 'task' as const, task }));
  const auto = getAutoTodos().map((a) => ({ kind: 'auto' as const, id: a.id, label: a.label }));
  return [...mine, ...auto];
}
const labelOf = (m: Match) => (m.kind === 'task' ? m.task.title : m.label);

const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5 };

/** Best match for the words the person used; several equally good ones mean "ask which". */
function findTasks(query: string, opts: { mineOnly?: boolean } = {}): Match[] {
  const all = candidates().filter((m) => !opts.mineOnly || m.kind === 'task');
  const q = query.toLowerCase().replace(/["“”]/g, '').trim();
  if (!q) return [];
  if (/^(it|that|that one|this|this one)$/.test(q) && lastTouched) {
    const hit = all.find((m) => m.kind === 'task' && m.task.id === lastTouched);
    if (hit) return [hit];
  }
  const idx = q.match(/^(?:the\s+)?(?:task\s+(?:number\s+)?(\d+)|(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|last)(?:\s+(?:one|task))?)$/);
  if (idx) {
    const n = idx[1] ? Number(idx[1]) : idx[2] === 'last' ? all.length : ORDINAL[idx[2]];
    return all[n - 1] ? [all[n - 1]] : [];
  }
  const exact = all.filter((m) => labelOf(m).toLowerCase() === q);
  if (exact.length) return exact;
  const qw = keyWords(q);
  if (!qw.length) return [];
  let best = 0;
  let hits: Match[] = [];
  for (const m of all) {
    const tw = keyWords(labelOf(m));
    const found = qw.filter((w) => tw.some((x) => x === w || (w.length > 3 && (x.startsWith(w) || w.startsWith(x))))).length;
    const score = found / qw.length;
    if (score > best) { best = score; hits = [m]; } else if (score === best && score > 0) hits.push(m);
  }
  return best >= 0.5 ? hits : [];
}

// ── Conversation state (one assistant per tab) ────────────────────────────────

type Pending =
  | { kind: 'time_for'; taskId: string; at: number }
  | { kind: 'title_for_reminder'; when: When; at: number }
  | { kind: 'task_title'; at: number }
  | { kind: 'class_remind'; target?: { class: string; section: string }; label: string; teacher?: string; at: number };
let pending: Pending | null = null;
type Undo = { label: string; run: () => void };
let undo: Undo | null = null;
/** The task the person last added or touched, for "move it to 5" / "delete that". */
let lastTouched: string | null = null;
const PENDING_TTL = 3 * 60_000;

export function resetTaskConversation() { pending = null; undo = null; lastTouched = null; }

function listReply(sir: string): LocalReply {
  const today = localDateString();
  const mine = tasksForToday(loadTasks());
  const auto = getAutoTodos().filter((a) => !a.done);
  const open = mine.filter((t) => !t.done);
  if (!open.length && !auto.length) return { reply: `${sir}nothing is left on your list for today.`, quickReplies: ['Add a task'] };
  const lines: string[] = [];
  open.forEach((t) => lines.push(`- ${t.title}${t.time ? ` — ${t.date === today ? formatTime12(t.time) : describeWhen({ date: t.date, time: t.time })}` : ''}${t.date < today ? ' (from earlier)' : ''}`));
  auto.forEach((a) => lines.push(`- ${a.label}`));
  const next = open.filter((t) => t.time && t.date === today && t.time >= hm(new Date())).sort((a, b) => a.time!.localeCompare(b.time!))[0];
  const total = open.length + auto.length;
  return {
    reply: `${sir}you have ${plural(total, 'thing')} on your list today:\n${lines.join('\n')}${next ? `\n\nNext up: **${next.title}** at ${formatTime12(next.time!)}.` : ''}`,
  };
}

const headsUp = (w: Pick<When, 'date' | 'time'>) =>
  new Date(`${w.date}T${w.time}:00`).getTime() - Date.now() > TASK_LEAD_MINUTES * 60_000 ? `, with a heads-up ${TASK_LEAD_MINUTES} minutes before` : '';

function cap(s: string) { return s.charAt(0).toUpperCase() + s.slice(1); }

function whichOne(verb: string, hits: Match[], buttons = true): LocalReply {
  if (!buttons) {
    return { reply: `I found ${hits.length} tasks that could be it:\n${hits.slice(0, 5).map((h) => `- ${labelOf(h)}`).join('\n')}\n\nWhich one should I ${verb}? Please say a few more words of its name.` };
  }
  return {
    reply: `I found ${hits.length} tasks that could be it. Which one should I ${verb}?`,
    quickReplies: hits.slice(0, 4).map((h) => `${cap(verb)} "${labelOf(h)}"`),
  };
}

function setTime(task: PersonalTask, when: When, sir: string): LocalReply {
  const prev = { date: task.date, time: task.time };
  updateTask(task.id, { date: when.date, time: when.time });
  lastTouched = task.id;
  undo = { label: 'time change', run: () => updateTask(task.id, prev) };
  return {
    reply: `${sir}I'll remind you about **${task.title}** ${describeWhen(when)}${when.rolled ? ' (that time has already passed today)' : ''}${headsUp(when)}.`,
    quickReplies: ['Undo', 'What are my tasks?'],
  };
}

// ── Class attendance reminders ────────────────────────────────────────────────

const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12' };
const normClass = (s: string) => { const c = s.toLowerCase().replace(/[\s.\-_]/g, ''); return ROMAN[c] ?? c; };

const CLASS_SKIP = new Set(['remind', 'nudge', 'ping', 'tell', 'ask', 'message', 'the', 'of', 'to', 'take', 'mark', 'for', 'class', 'teacher', 'teachers', 'attendance', 'please', 'now', 'today', 'about', 'and', 'send', 'a', 'i', 'her', 'him', 'them', 'their', 'is', 'in', 'on', 'with', 'me', 'section', 'its', 'has', 'not', 'yet', 'marked']);
const sameClass = (a: string, b: string) =>
  a === b || (a.length >= 3 && b.length >= 3 && /^[a-z]+$/.test(a + b) && (a.startsWith(b) || b.startsWith(a)));

/** "class 5 A", "5A", "V-A", "nursery a", "the class teacher of IX" → matching rows. */
function findClassRows<R extends { class: string; section: string }>(t: string, rows: R[]): R[] {
  const ws = t.replace(/'s\b/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const match = (c: string, sec?: string) => rows.filter((r) => sameClass(normClass(r.class), c) && (!sec || r.section.toLowerCase() === sec));
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    const afterClass = ws[i - 1] === 'class';
    if (CLASS_SKIP.has(w) && !(afterClass && w === 'i')) continue;
    const next = ws[i + 1] === 'section' ? ws[i + 2] : ws[i + 1];
    if (next && /^[a-z]$/.test(next)) { const hit = match(normClass(w), next); if (hit.length) return hit; }
    const glued = w.match(/^(\d{1,2}|[ivx]+|[a-z]{3,}?)([a-z])$/);
    if (glued) { const hit = match(normClass(glued[1]), glued[2]); if (hit.length) return hit; }
    const whole = match(normClass(w));
    if (whole.length) return whole;
  }
  return [];
}

async function classReminder(text: string, sir: string): Promise<LocalReply | null> {
  const t = text.toLowerCase();
  if (!/\battendance\b/.test(t) || !/\b(remind|nudge|ping|tell|ask|message)\b/.test(t)) return null;
  if (/\bremind me\b/.test(t)) return null; // the principal's own reminder, not a teacher's
  const all = /\b(all|every|each)\b.*\b(teachers?|classes)\b|\bremind all\b/.test(t);
  let overview;
  try { overview = await attendanceApi.getClassOverview(); } catch { return { reply: "I couldn't load today's class attendance just now. Please try again." }; }
  const rows = overview.classes.map((r) => ({ ...r, marked: r.marked ?? r.present > 0 }));
  if (all) {
    const unmarked = rows.filter((r) => !r.marked);
    if (!unmarked.length) return { reply: `${sir}every class has marked attendance today. No one needs a reminder.` };
    pending = { kind: 'class_remind', label: plural(unmarked.length, 'class'), at: Date.now() };
    return { reply: `${unmarked.length === 1 ? 'One class has' : `${unmarked.length} classes have`} not marked attendance yet. Send each class teacher a reminder now? It pops up on their screen.`, quickReplies: ['Yes, send it', 'No'] };
  }
  const found = findClassRows(t, rows);
  if (!found.length) {
    if (!/\b(class|teacher)\b/.test(t)) return null;
    return { reply: `Which class? Please say it like "remind class 5 A to take attendance", or tap the class on the Class attendance card.` };
  }
  if (found.length > 1) return { reply: `Which section?`, quickReplies: found.slice(0, 4).map((r) => `Remind class ${r.class} ${r.section} to take attendance`) };
  const r = found[0];
  const label = `${r.class}-${r.section}`;
  if (r.marked) return { reply: `${sir}${label} has already marked attendance today: ${r.present} of ${r.totalStudents} present.` };
  if (!r.classTeacherName) return { reply: `${label} has no class teacher assigned, so there's no one to remind. You can assign one under Classes.` };
  pending = { kind: 'class_remind', target: { class: r.class, section: r.section }, label, teacher: r.classTeacherName, at: Date.now() };
  return { reply: `Send ${r.classTeacherName} (class teacher of ${label}) a reminder to mark attendance now?`, quickReplies: ['Yes, send it', 'No'] };
}

async function sendClassReminder(p: Extract<Pending, { kind: 'class_remind' }>): Promise<LocalReply> {
  try {
    const res = await attendanceApi.remindUnmarked(p.target);
    const parts: string[] = [];
    if (res.reminded.length) parts.push(`Sent to ${res.reminded.map((x) => x.teacherName).join(', ')}. It pops up on their screen.`);
    if (res.recentlyReminded.length) parts.push(`${res.recentlyReminded.join(', ')} ${res.recentlyReminded.length === 1 ? 'was' : 'were'} already reminded in the last 10 minutes, so I didn't send another.`);
    if (res.noTeacher.length) parts.push(`No class teacher with a login for ${res.noTeacher.join(', ')}.`);
    if (!res.unmarked.length) parts.push(p.target ? `${p.label} is marked now.` : 'Every class is marked now.');
    return { reply: parts.join(' ') || 'Done.' };
  } catch (err) {
    return { reply: `The reminder didn't go: ${err instanceof Error ? err.message : 'please try again'}.` };
  }
}

// ── Main entry ────────────────────────────────────────────────────────────────

const YES = /^(yes|yeah|yep|haan|ha|han|ok|okay|sure|send|send it|yes,? send it|go ahead|do it|confirm|हाँ|हां|जी|जी हाँ|भेजो|भेज दो)$/i;
const NO = /^(no|nope|nahi|cancel|stop|don'?t|leave it|never ?mind|nahin|नहीं|रहने दो)$/i;

/**
 * Handles the message if it's about the person's tasks / reminders, else null.
 * `salutation` ("Ma'am") starts friendly replies.
 */
export async function handleTaskCommand(input: string, opts: { salutation?: string } = {}): Promise<LocalReply | null> {
  const text = cleanup(input);
  if (!text) return null;
  const lower = text.toLowerCase();
  const sir = opts.salutation ? `${opts.salutation}, ` : '';
  const now = new Date();
  if (pending && Date.now() - pending.at > PENDING_TTL) pending = null;

  // Undo
  if (/^(undo|undo that|undo it|wapas karo|revert)$/.test(lower)) {
    if (!undo) return { reply: 'There is nothing to undo.' };
    const u = undo; undo = null; u.run();
    return { reply: `Undone (${u.label}).` };
  }

  // Answers to a question I asked
  if (pending?.kind === 'class_remind') {
    if (YES.test(lower)) { const p = pending; pending = null; return sendClassReminder(p); }
    if (NO.test(lower)) { pending = null; return { reply: "Okay, I won't send it." }; }
  }
  if (pending?.kind === 'time_for') {
    const waitingId = pending.taskId;
    const when = parseTimeAnswer(lower.replace(/^(at|by|around)\s+/, ''), now);
    const leftover = when ? stripSpans(lower, when.spans).replace(/^(at|on|by|remind me|ok|okay)\b/g, '').trim() : '';
    if (when && leftover.split(/\s+/).filter(Boolean).length <= 2) {
      const task = loadTasks().find((t) => t.id === waitingId);
      pending = null;
      if (task) return setTime(task, when, sir);
    }
    if (/^(no|no time|no reminder|nahi|nahin|नहीं|रहने दो|skip|just add it|no need|leave it)$/.test(lower)) { pending = null; return { reply: 'Okay, it is on your list without a reminder.' }; }
  }
  if (pending?.kind === 'task_title' && !/\b(remind|delete|remove|mark|move|what|show|cancel)\b/.test(lower)) {
    pending = null;
    return handleTaskCommand(`add task ${text}`, opts);
  }
  if (pending?.kind === 'title_for_reminder' && !/\b(remind|task|delete|remove|mark|move|what|show)\b/.test(lower)) {
    const when = pending.when; pending = null;
    const task = addTask({ title: tidyTitle(text), date: when.date, time: when.time });
    lastTouched = task.id;
    undo = { label: 'new reminder', run: () => deleteTask(task.id) };
    return { reply: `${sir}I'll remind you to **${task.title}** ${describeWhen(when)}.`, quickReplies: ['Undo'] };
  }

  // List
  if (/^(what'?s next|what is next|my tasks|my reminders|my to ?do( list)?|show tasks|tasks|to ?do list|aaj kya hai)$/.test(lower)
    || /\b(what|show|list|tell|read|any)\b.*\b(tasks?|to ?dos?|to do list|reminders?|my list|my day|left to do)\b/.test(lower)
    || /(मेरे|आज के).*(काम|टास्क|रिमाइंडर)/.test(lower)) {
    if (!/\b(add|create|delete|remove|set)\b/.test(lower)) return listReply(sir);
  }

  // Clear completed
  if (/\b(clear|remove|delete)\b.*\b(completed|done|finished|ticked)\b/.test(lower) && /\b(tasks?|items?|list|ones)\b/.test(lower)) {
    const done = loadTasks().filter((t) => t.done);
    if (!done.length) return { reply: 'There are no completed tasks to clear.' };
    done.forEach((t) => deleteTask(t.id));
    undo = { label: 'cleared tasks', run: () => done.forEach(restoreTask) };
    return { reply: `Cleared ${plural(done.length, 'completed task')}.`, quickReplies: ['Undo'] };
  }

  // Class attendance reminders ("remind 5A's class teacher to take attendance")
  const classReply = await classReminder(text, sir);
  if (classReply) return classReply;

  // Cancel just the reminder, keep the task
  const cancelRem = lower.match(/^(?:cancel|remove|delete|turn off|stop)\s+(?:the\s+)?(?:reminder|alarm)s?\s+(?:for|about|of|on)?\s*(.+)$/);
  if (cancelRem) {
    const hits = findTasks(cancelRem[1], { mineOnly: true }).filter((h) => h.kind === 'task' && h.task.time);
    if (hits.length === 1 && hits[0].kind === 'task') {
      const task = hits[0].task;
      const prev = { time: task.time, date: task.date };
      updateTask(task.id, { time: undefined });
      undo = { label: 'reminder removed', run: () => updateTask(task.id, prev) };
      return { reply: `Reminder for **${task.title}** is off. The task is still on your list.`, quickReplies: ['Undo'] };
    }
    if (hits.length > 1) return whichOne('cancel the reminder for', hits);
    return { reply: "I couldn't find a reminder by that name.", quickReplies: ['What are my tasks?'] };
  }

  // Delete
  const del = lower.match(/^(?:delete|remove|cancel|drop|scratch|erase|hatao)\s+(?:the\s+)?(task|to ?do|item)?\s*(?:called|named|for|about|to)?\s*(.+?)(?:\s+(?:task|from\s+(?:my\s+)?(?:list|tasks|to ?do(?: list)?)))?$/);
  if (del) {
    const said = del[2].replace(/["“”]/g, '');
    const hits = findTasks(said, { mineOnly: true });
    const aboutTasks = !!del[1] || /\b(task|from (my )?(list|tasks|to ?do))\b/.test(lower);
    if (hits.length === 1 && hits[0].kind === 'task') {
      const gone = deleteTask(hits[0].task.id)!;
      undo = { label: `deleted “${gone.title}”`, run: () => restoreTask(gone) };
      return { reply: `Deleted **${gone.title}**${gone.time ? ' and its reminder' : ''}.`, quickReplies: ['Undo'] };
    }
    if (hits.length > 1) return whichOne('delete', hits);
    if (aboutTasks) {
      const auto = findTasks(said).find((h) => h.kind === 'auto');
      if (auto) return { reply: `"${labelOf(auto)}" comes from the school's live work, so I can't delete it. I can mark it done for today instead.`, quickReplies: [`Mark "${labelOf(auto)}" done`] };
      return { reply: "I couldn't find that task on your list.", quickReplies: ['What are my tasks?'] };
    }
    // Not clearly about my tasks ("delete student Rahul") — the normal assistant handles it.
  }

  // Mark done / not done
  const doneM =
    lower.match(/^(?:mark|tick|tick off|check off|set)\s+(?:the\s+)?(?:task\s+)?(.+?)\s+(?:as\s+)?(done|complete|completed|finished|not done|undone|incomplete)$/) ??
    lower.match(/^(?:tick|tick off|check off|complete|finish)\s+(?:the\s+)?(?:task\s+)?(.+)$/) ??
    lower.match(/^(?:i(?:'ve| have)?\s+)?(?:done|finished|completed)\s+(?:the\s+)?(?:task\s+)?(.+)$/) ??
    lower.match(/^(?:the\s+)?(?:task\s+)?(.+?)\s+(?:is|has been)\s+(done|completed|finished|ho gaya)$/);
  if (doneM) {
    const undoneWanted = /not done|undone|incomplete/.test(doneM[2] ?? '');
    const hits = findTasks(doneM[1]);
    if (hits.length === 1) {
      const h = hits[0];
      if (h.kind === 'task') {
        const was = !!h.task.done;
        updateTask(h.task.id, { done: !undoneWanted });
        lastTouched = h.task.id;
        undo = { label: 'tick', run: () => updateTask(h.task.id, { done: was }) };
      } else {
        tickAutoTodo(h.id, !undoneWanted);
        undo = { label: 'tick', run: () => tickAutoTodo(h.id, undoneWanted) };
      }
      const left = tasksForToday(loadTasks()).filter((t) => !t.done).length + getAutoTodos().filter((a) => !a.done).length;
      return { reply: undoneWanted ? `**${labelOf(h)}** is back on your list.` : `Done: **${labelOf(h)}**. ${left === 0 ? 'Your list is clear for today!' : `${plural(left, 'thing')} left.`}`, quickReplies: ['Undo'] };
    }
    if (hits.length > 1) return whichOne('mark done', hits.map((h) => h));
    if (/\btask\b/.test(lower)) return { reply: "I couldn't find that task on your list.", quickReplies: ['What are my tasks?'] };
  }
  // A quick-reply "Mark done "X"" from whichOne
  const markQuoted = text.match(/^mark done "(.+)"$/i);
  if (markQuoted) return handleTaskCommand(`mark ${markQuoted[1]} done`, opts);

  // Postpone by N minutes
  const by = lower.match(/^(?:postpone|push|delay|shift|move)\s+(?:the\s+)?(?:task\s+|reminder\s+(?:for\s+)?)?(.+?)\s+by\s+(\d+|half an hour|an hour|one hour|\w+)\s*(minutes?|mins?|hours?|hrs?)?$/);
  if (by) {
    const hits = findTasks(by[1], { mineOnly: true });
    if (hits.length === 1 && hits[0].kind === 'task') {
      const task = hits[0].task;
      const n = /half/.test(by[2]) ? 30 : /hour/.test(by[2]) ? 60 : (/^\d+$/.test(by[2]) ? Number(by[2]) : NUM_WORDS[by[2]] ?? NaN) * (/^h/.test(by[3] ?? '') ? 60 : 1);
      if (!Number.isFinite(n) || n <= 0) return { reply: 'By how many minutes?' };
      const base = task.time ? new Date(`${task.date}T${task.time}:00`) : now;
      const at = new Date(Math.max(base.getTime(), now.getTime() - 60_000) + n * 60_000);
      return setTime(task, { date: localDateString(at), time: hm(at), spans: [] }, sir);
    }
    if (hits.length > 1) return whichOne('postpone', hits, false);
  }

  // Reschedule: "move X to 5 pm", "change the time of X to 4", "reschedule X for tomorrow 10 am"
  const move = lower.match(/^(?:move|reschedule|shift|postpone|change the time (?:of|for)|set the time (?:of|for)|change time (?:of|for))\s+(?:the\s+)?(?:task\s+|reminder\s+(?:for\s+)?)?(.+?)\s+(?:to|for|till|until|at)\s+(.+)$/);
  if (move) {
    const when = parseTimeAnswer(move[2], now);
    if (when) {
      const hits = findTasks(move[1], { mineOnly: true });
      if (hits.length === 1 && hits[0].kind === 'task') return setTime(hits[0].task, when, sir);
      if (hits.length > 1) return whichOne('move', hits, false);
      return { reply: "I couldn't find that task on your list.", quickReplies: ['What are my tasks?'] };
    }
  }

  // Rename / edit: "rename X to Y", "change task X to Y", "edit X to say Y"
  const ren = lower.match(/^(?:rename|edit|change|update)\s+(?:the\s+)?(task\s+)?(.+?)\s+(?:to say|to read|to)\s+(.+)$/);
  if (ren) {
    const hits = findTasks(ren[2], { mineOnly: true });
    if (hits.length === 1 && hits[0].kind === 'task') {
      const task = hits[0].task;
      const origNew = text.slice(text.toLowerCase().lastIndexOf(ren[3]));
      const when = parseWhen(origNew, now);
      const title = tidyTitle(when ? stripSpans(origNew, when.spans) : origNew);
      if (when && title.length < 2) return setTime(task, when, sir);
      const prev = { title: task.title, time: task.time, date: task.date };
      updateTask(task.id, { title, ...(when ? { time: when.time, date: when.date } : {}) });
      lastTouched = task.id;
      undo = { label: 'edit', run: () => updateTask(task.id, prev) };
      return { reply: `Changed to **${title}**${when ? `, reminder ${describeWhen(when)}` : ''}.`, quickReplies: ['Undo'] };
    }
    if (hits.length > 1) return whichOne('edit', hits, false);
    if (ren[1]) return { reply: "I couldn't find that task on your list.", quickReplies: ['What are my tasks?'] };
  }

  // Remind me … / set a reminder …
  const remind = text.match(/^(?:remind me|set (?:a |an )?(?:reminder|alarm)|create (?:a )?reminder|add (?:a )?reminder|yaad dila(?:na|o|dena)?|मुझे याद दिला(?:ना|ओ|देना)?|याद दिला(?:ना|ओ|देना)?)(?:\s+|$)(.*)$/i);
  const meeting = lower.match(/^(?:i have|i've got|i got|there(?:'s| is)|schedule|add|set up|book)\s+(?:a |an )?(meeting|call|appointment|visit|interview|inspection)\b(.*)$/);
  if (remind || (meeting && parseWhen(lower, now))) {
    const body = remind ? remind[1] : `${meeting![1]}${meeting![2]}`;
    const when = parseWhen(body, now);
    let title = tidyTitle(when ? stripSpans(body, when.spans) : body)
      .replace(/^(?:for|about|to)\s+/i, '');
    if (meeting && !remind) title = cap(title);
    if (title.length < 2) {
      if (when) { pending = { kind: 'title_for_reminder', when, at: Date.now() }; return { reply: `What should I remind you about ${describeWhen(when)}?` }; }
      return { reply: 'What should I remind you about, and at what time?' };
    }
    const task = addTask({ title, date: when?.date, time: when?.time });
    lastTouched = task.id;
    undo = { label: 'new reminder', run: () => deleteTask(task.id) };
    if (!when) {
      pending = { kind: 'time_for', taskId: task.id, at: Date.now() };
      return { reply: `I've added **${task.title}** to your list. What time should I remind you?`, quickReplies: ['In 15 minutes', 'At 12 pm', 'No reminder'] };
    }
    return {
      reply: `${sir}I'll remind you about **${task.title}** ${describeWhen(when)}${when.rolled ? ' (that time has already passed today)' : ''}${headsUp(when)}.`,
      quickReplies: ['Undo', 'What are my tasks?'],
    };
  }

  // Add task
  const add =
    text.match(/^(?:add|create|make|new|put|note(?: down)?|write(?: down)?|jot(?: down)?)\s+(?:a\s+)?(?:new\s+)?(?:task|to ?do|item)\s*(?::|-|to|called|named|for|that says)?\s*(.+)$/i) ??
    text.match(/^(?:add|put)\s+(.+?)\s+(?:to|in|on)\s+(?:my\s+)?(?:tasks?|to ?do(?: list)?|list)$/i) ??
    text.match(/^(?:task|to ?do)\s*[:-]\s*(.+)$/i);
  if (add || /^add a task$/i.test(text)) {
    if (!add) { pending = { kind: 'task_title', at: Date.now() }; return { reply: 'What is the task?' }; }
    const when = parseWhen(add[1], now);
    const title = tidyTitle(when ? stripSpans(add[1], when.spans) : add[1]);
    if (title.length < 2) { pending = { kind: 'task_title', at: Date.now() }; return { reply: 'What is the task?' }; }
    const task = addTask({ title, date: when?.date, time: when?.time });
    lastTouched = task.id;
    undo = { label: 'new task', run: () => deleteTask(task.id) };
    if (when) return { reply: `Added **${task.title}**. I'll remind you ${describeWhen(when)}${when.rolled ? ' (that time has already passed today)' : ''}.`, quickReplies: ['Undo'] };
    pending = { kind: 'time_for', taskId: task.id, at: Date.now() };
    return { reply: `Added **${task.title}** to your list. Want a reminder? Tell me a time, or say "no".`, quickReplies: ['In 30 minutes', 'No reminder'] };
  }

  // "Add a task" quick reply / "In 15 minutes" with nothing pending
  if (/^(no reminder|no)$/.test(lower) && !pending) return null;
  return null;
}
