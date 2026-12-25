// ── What the planner assistant is shown of a plan ───────────────────────────
// A plan holds about 300 days. Sending all of them made one small change cost $0.06
// (25,000 tokens, 2026-12-25), so the model gets the weeks around today, the days the
// request names, and a short outline of the whole year. When that is not enough it
// asks for more days (plan-assistant.service), so nothing in the plan is out of reach.

import type { IAcademicPlan, IAcademicPlanDay } from './academic-plan.model';
import type { ChapterRef, PlanOperation } from './plan-assistant.ops';

type DateKeyOf = (d: Date) => string;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86_400_000;
export const weekdayOf = (key: string): string => WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];
export const addDays = (key: string, n: number): string => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysApart = (a: string, b: string): number => Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS;
const mondayOf = (key: string): string => addDays(key, -((new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7));

export const classLabel = (plan: Pick<IAcademicPlan, 'class' | 'section' | 'subject'>): string =>
  `Class ${plan.class}${plan.section ? `-${plan.section}` : ''} ${plan.subject}`;

/** No request is shown more days than this. The outline still covers the rest. */
export const MAX_DAYS_SHOWN = 90;
/** Days on each side of a date the user named, for "the nearest day that has a period". */
const AROUND = 3;
const MAX_CHAPTER_DAYS = 30;

// ── Dates people write or say ────────────────────────────────────────────────

const MONTHS: [RegExp, string][] = [
  [/^(?:jan(?:uary)?|जनवरी)$/i, '01'], [/^(?:feb(?:ruary)?|फ़रवरी|फरवरी)$/i, '02'], [/^(?:mar(?:ch)?|मार्च)$/i, '03'], [/^(?:apr(?:il)?|अप्रैल)$/i, '04'],
  [/^(?:may|मई)$/i, '05'], [/^(?:june?|जून)$/i, '06'], [/^(?:july?|जुलाई)$/i, '07'], [/^(?:aug(?:ust)?|अगस्त)$/i, '08'], [/^(?:sept?(?:ember)?|सितंबर|सितम्बर)$/i, '09'],
  [/^(?:oct(?:ober)?|अक्टूबर|अक्तूबर)$/i, '10'], [/^(?:nov(?:ember)?|नवंबर|नवम्बर)$/i, '11'], [/^(?:dec(?:ember)?|दिसंबर|दिसम्बर)$/i, '12'],
];
const monthNumber = (word: string): string | undefined => MONTHS.find(([re]) => re.test(word))?.[1];
const NEXT_MONTH = /\b(?:next|coming|agle|aglay)\s+(?:month|mahin[ae]|mahine)\b|अगले\s+(?:महीने|माह)/i;
const LAST_MONTH = /\b(?:last|previous|pichh?le)\s+(?:month|mahin[ae]|mahine)\b|पिछले\s+(?:महीने|माह)/i;
const THIS_MONTH = /\b(?:this|is)\s+(?:month|mahin[ae]|mahine)\b|इस\s+(?:महीने|माह)/i;
const SPAN = /\b(?:to|till|until|through|between|se|tak)\b|से|तक/i;

const isDate = (key: string): boolean => { const t = Date.parse(`${key}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === key; };

/** Every date and every whole month a text names. Reads too much rather than too little: a wrong hit only shows a few extra days. */
export function datesInText(text: string, today: string, first: string, last: string): { dates: string[]; months: string[] } {
  const s = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  const dates = new Set<string>();
  const months = new Set<string>();
  const years = [...new Set([first, today, last].map((k) => Number(k.slice(0, 4))))];
  const nearest = (keys: string[]) => {
    const inPlan = keys.filter((k) => k >= first && k <= last);
    return (inPlan.length ? inPlan : keys).sort((a, b) => daysApart(a, today) - daysApart(b, today))[0];
  };
  const add = (day: string, month: string, year?: string) => {
    const dd = day.padStart(2, '0');
    const found = (year ? [Number(year.length === 2 ? `20${year}` : year)] : years).map((y) => `${y}-${month}-${dd}`).filter(isDate);
    if (found.length) dates.add(nearest(found));
  };

  for (const m of s.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)) if (isDate(m[1])) dates.add(m[1]);
  for (const m of s.matchAll(/(?<![\d-])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?(?![\d-])/g)) if (Number(m[2]) >= 1 && Number(m[2]) <= 12) add(m[1], m[2].padStart(2, '0'), m[3]);

  const words = [...s.matchAll(/[\p{L}\p{M}]+|\d+/gu)].map((m) => m[0]);
  words.forEach((w, i) => {
    const month = monthNumber(w);
    if (!month) return;
    const near = (j: number) => (/^\d{1,2}$/.test(words[j] ?? '') && Number(words[j]) >= 1 && Number(words[j]) <= 31 ? words[j] : undefined);
    const year = [words[i + 1], words[i + 2]].find((x) => /^20\d{2}$/.test(x ?? ''));
    // "4 January", "4th of January", "January 4"
    const before = near(i - 1) ?? (/^(?:st|nd|rd|th|of)$/i.test(words[i - 1] ?? '') ? near(i - 2) ?? near(i - 3) : undefined);
    const day = before ?? near(i + 1);
    if (day) { add(day, month, year); return; }
    // Short forms and "may" are ordinary words as well, so alone they need a word that makes them a month.
    const plain = w.length > 3 || /[^\x00-\x7F]/.test(w);
    if (plain || /^(?:in|of|for|during|from|till|until|next|last)$/i.test(words[i - 1] ?? '') || /^(?:mein|me|ka|ki|ke|month)$/i.test(words[i + 1] ?? '')) {
      months.add(nearest((year ? [Number(year)] : years).map((y) => `${y}-${month}-15`)).slice(0, 7));
    }
  });
  // "the 15th", "15 tarikh": this month's, last month's or next month's
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})\s*(?:st|nd|rd|th|tarikh|tareekh|तारीख)(?![\p{L}\d])(?!\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|period|chapter|lesson))/giu)) {
    for (const shift of [-1, 0, 1]) {
      const at = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
      at.setUTCMonth(at.getUTCMonth() + shift);
      const key = `${at.toISOString().slice(0, 7)}-${m[1].padStart(2, '0')}`;
      if (isDate(key)) dates.add(key);
    }
  }
  const monthAway = (n: number) => { const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
  if (NEXT_MONTH.test(s)) months.add(monthAway(1));
  if (LAST_MONTH.test(s)) months.add(monthAway(-1));
  if (THIS_MONTH.test(s)) months.add(monthAway(0));

  // "from 4 January to 12 January"
  const sorted = [...dates].sort();
  if (sorted.length === 2 && SPAN.test(s) && daysApart(sorted[0], sorted[1]) <= 62) {
    for (let k = addDays(sorted[0], 1); k < sorted[1]; k = addDays(k, 1)) dates.add(k);
  }
  return { dates: [...dates].sort(), months: [...months].sort() };
}

// ── Which days to show ───────────────────────────────────────────────────────

/** The days and Monthly Planner months the model gets in full. */
export class ShownDays {
  readonly days = new Set<string>();
  readonly months = new Set<string>();
  private readonly inPlan: string[];

  constructor(plan: Pick<IAcademicPlan, 'days'>, dateKeyOf: DateKeyOf) {
    this.inPlan = [...new Set(plan.days.map((d) => dateKeyOf(new Date(d.date))))].sort();
  }
  get first(): string { return this.inPlan[0] ?? ''; }
  get last(): string { return this.inPlan[this.inPlan.length - 1] ?? ''; }
  has(key: string): boolean { return this.days.has(key); }

  /** Adds the plan's own days in a range. False when that brought nothing new. */
  add(from: string, to: string): boolean {
    const before = this.days.size + this.months.size;
    for (const k of this.inPlan) {
      if (k < from || k > to || this.days.has(k)) continue;
      if (this.days.size >= MAX_DAYS_SHOWN) break;
      this.days.add(k);
      this.months.add(k.slice(0, 7));
    }
    return this.days.size + this.months.size > before;
  }
  addMonth(month: string): boolean {
    const isNew = !this.months.has(month);
    this.months.add(month);
    return isNew;
  }
  /** Days a proposal would change without the model having seen them. */
  unseenIn(operations: PlanOperation[], monthsWithRows: Set<string>): { days: string[]; months: string[] } {
    const days = datesOf(operations).filter((k) => this.inPlan.includes(k) && !this.days.has(k));
    const months = operations.flatMap((o) => (o.type === 'monthly_row' && monthsWithRows.has(o.monthKey) && !this.months.has(o.monthKey) ? [o.monthKey] : []));
    return { days, months };
  }
}

const datesOf = (operations: PlanOperation[]): string[] => operations.flatMap((o) =>
  (o.type === 'swap_days' ? [o.fromDate, o.toDate] : o.type === 'postpone' ? [o.fromDate] : o.type === 'monthly_row' ? [] : [o.date]));

export function daysNeeded(
  plan: Pick<IAcademicPlan, 'days'>, request: { message: string; history: { content: string }[]; pendingOperations?: PlanOperation[] },
  today: string, dateKeyOf: DateKeyOf,
): ShownDays {
  const shown = new ShownDays(plan, dateKeyOf);
  // The days asked about go first, so the cap can never push them out.
  const texts = [request.message, ...request.history.slice(-4).map((h) => h.content)];
  for (const key of datesOf(request.pendingOperations ?? [])) shown.add(addDays(key, -AROUND), addDays(key, AROUND));
  for (const o of request.pendingOperations ?? []) if (o.type === 'monthly_row') shown.addMonth(o.monthKey);
  for (const text of texts) {
    const named = datesInText(text, today, shown.first || today, shown.last || today);
    for (const key of named.dates) shown.add(addDays(key, -AROUND), addDays(key, AROUND));
    for (const month of named.months) { shown.add(`${month}-01`, `${month}-31`); shown.addMonth(month); }
  }
  // Last week, this week and the two after it.
  const monday = mondayOf(today);
  shown.add(addDays(monday, -7), addDays(monday, 20));
  shown.addMonth(today.slice(0, 7));
  // A chapter named: its first and last lessons, then those closest to today.
  const said = texts.join('\n').toLowerCase().replace(/\s+/g, ' ');
  const chapters = new Set(plan.days.flatMap((d) => (d.chapterName && d.chapterName.trim().length > 2 ? [d.chapterName] : [])));
  for (const name of chapters) {
    if (!said.includes(name.trim().toLowerCase().replace(/\s+/g, ' '))) continue;
    const keys = plan.days.filter((d) => d.chapterName === name).map((d) => dateKeyOf(new Date(d.date))).sort();
    const closest = [...keys].sort((a, b) => daysApart(a, today) - daysApart(b, today));
    const wanted = new Set([keys[0], keys[keys.length - 1], ...closest]);
    [...wanted].slice(0, MAX_CHAPTER_DAYS).forEach((k) => shown.add(k, k));
  }
  return shown;
}

// ── The text ─────────────────────────────────────────────────────────────────

const counts = (days: IAcademicPlanDay[]): string => {
  const n = new Map<string, number>();
  for (const d of days) n.set(d.status, (n.get(d.status) ?? 0) + 1);
  return [...n].map(([status, c]) => `${c} ${status}`).join(', ');
};

/** The whole year in a few lines: each run of days on one chapter or exam, with how far it has got. */
function outline(days: { key: string; d: IAcademicPlanDay }[], today: string): string {
  const runs: { name: string; items: { key: string; d: IAcademicPlanDay }[] }[] = [];
  for (const item of days) {
    if (item.d.blockType === 'buffer') continue;
    const kind = item.d.blockType === 'teach' ? '' : ` (${item.d.blockType})`;
    const name = `${item.d.chapterName ?? item.d.examName ?? 'no chapter'}${kind}`;
    const run = runs[runs.length - 1]?.name === name ? runs[runs.length - 1] : undefined;
    if (run) run.items.push(item); else runs.push({ name, items: [item] });
  }
  const lines = runs.map(({ name, items }) => {
    const topics = [...new Set(items.flatMap(({ d }) => (d.topicTitle ? [d.topicTitle.slice(0, 60)] : [])))];
    const [from, to] = [items[0].key, items[items.length - 1].key];
    return `- ${from}${to === from ? '' : ` to ${to}`}: ${name}, ${items.length} day${items.length === 1 ? '' : 's'} (${counts(items.map((i) => i.d))})${topics.length ? `, topics: ${topics.slice(0, 12).join('; ')}${topics.length > 12 ? '; more' : ''}` : ''}`;
  });
  const teach = days.filter(({ d }) => d.blockType === 'teach');
  const late = teach.filter(({ key, d }) => key < today && d.status !== 'completed');
  const free = days.filter(({ key, d }) => key >= today && d.blockType === 'buffer');
  return [
    `Teaching days in the year: ${teach.length} (${counts(teach.map(({ d }) => d)) || 'none'}).`,
    `Due before today and not completed: ${late.length ? `${late.length}: ${late.slice(-20).map(({ key, d }) => `${key} ${d.chapterName ?? ''} (${d.status})`).join('; ')}${late.length > 20 ? ' (latest 20)' : ''}` : 'none'}.`,
    `Free periods from today: ${free.length ? `${free.length}, the first: ${free.slice(0, 6).map(({ key }) => `${key} ${weekdayOf(key)}`).join('; ')}` : 'none'}.`,
    ...lines,
  ].join('\n');
}

export function describePlan(
  { plan, teacherName, chapters, today, dateKeyOf, shown }:
  { plan: IAcademicPlan; teacherName: string; chapters: ChapterRef[]; today: string; dateKeyOf: DateKeyOf; shown: ShownDays },
): string {
  // Models are unreliable at date arithmetic, so every relative date is worked out here.
  const all = plan.days.map((d) => ({ key: dateKeyOf(new Date(d.date)), d })).sort((a, b) => a.key.localeCompare(b.key));
  const periodDates = new Set(all.map(({ key }) => key));
  const describeDate = (key: string) => `${key} ${weekdayOf(key)}${periodDates.has(key) ? '' : ' (no period)'}`;
  const calendar = Array.from({ length: 22 }, (_, i) => describeDate(addDays(today, i - 7))).join('\n');
  const upcoming = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(today, i + 1);
    const name = new Date(`${key}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    return `- ${name} / next ${name} => ${describeDate(key)}`;
  });
  const monday = mondayOf(today);
  const relative = [
    `- yesterday => ${describeDate(addDays(today, -1))}`,
    `- today => ${describeDate(today)}`,
    `- tomorrow => ${describeDate(addDays(today, 1))}`,
    ...upcoming,
    `- this week => ${monday} to ${addDays(monday, 6)}`,
    `- next week => ${addDays(monday, 7)} to ${addDays(monday, 13)}`,
  ].join('\n');

  const lines = all.flatMap(({ key, d }, i) => {
    if (!shown.has(key)) return i > 0 && shown.has(all[i - 1].key) ? ['... (days not listed)'] : [];
    const parts = [`${key} ${weekdayOf(key)}`, d.blockType, d.status];
    if (d.chapterName) parts.push(`chapter: ${d.chapterName}`);
    if (d.examName) parts.push(`exam: ${d.examName}`);
    if (d.topicTitle) parts.push(`topic: ${d.topicTitle}`);
    if (d.periodLabel) parts.push(`period: ${d.periodLabel}`);
    if (d.classWork) parts.push(`classWork: ${d.classWork}`);
    if (d.homeWork) parts.push(`homeWork: ${d.homeWork}`);
    if (d.teachingAid) parts.push(`teachingAid: ${d.teachingAid}`);
    if (d.remarks) parts.push(`remarks: ${d.remarks}`);
    return [parts.join(' | ')];
  });

  const rows = plan.monthlyRows ?? [];
  const monthly = rows.filter((r) => shown.months.has(r.monthKey))
    .map((r) => [r.monthKey, r.chapterName, r.teachingMethod && `teachingMethod: ${r.teachingMethod}`,
      r.teachingAid && `teachingAid: ${r.teachingAid}`, r.classWork && `classWork: ${r.classWork}`,
      r.homeWork && `homeWork: ${r.homeWork}`].filter(Boolean).join(' | '))
    .join('\n');
  const otherMonths = [...new Set(rows.filter((r) => !shown.months.has(r.monthKey)).map((r) => r.monthKey))].sort();

  return [
    `Plan: ${classLabel(plan)}, taught by ${teacherName}.`,
    `Today is ${today} (${weekdayOf(today)}).`,
    `Relative dates (use exactly these):\n${relative}`,
    `Calendar:\n${calendar}`,
    `Chapters:\n${chapters.map((c) => `- ${c.name}`).join('\n') || '(none)'}`,
    `Outline of the whole year:\n${outline(all, today)}`,
    `Plan days, only the ones this request seems to need (date | type | status | details):\n${lines.join('\n') || '(none)'}`,
    `Monthly Planner rows:\n${monthly || '(empty for the months listed)'}${otherMonths.length ? `\n(Not listed, but filled in: ${otherMonths.join(', ')})` : ''}`,
  ].join('\n\n');
}
