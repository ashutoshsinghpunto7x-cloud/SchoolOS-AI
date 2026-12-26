// ── Reading a question that sets one period against another (pure) ──────────
// "visitors this week vs last week", "is mahine ki fees pichle mahine se zyada?",
// "और पिछले हफ़्ते से तुलना?". Answering only one of the two periods looks like an
// answer and is not one, so these are read before the single-day questions.

import { hasQualifiers } from '../assistant-brain/brain.routing';
import { shiftDays } from './date-range';
import { NAMES_WORDS, isOnlyWhatChanged, readDayQuestion, type DayTopic } from './day-question';
import { unknownName } from './student-compare';
import { normalize } from './nlu/normalize';
import { readSlots, type NameCandidate } from './nlu/slots';
import { resolveWhen, stripWhen, type Lean, type When } from './nlu/when';
import { NOT_A_LOOKUP, readRecordQuestion, subjectsOf, type RecordTopic } from './record-question';

/** Marks of the school, a class or one pupil, one school year against another. */
export interface YearMarks { className: string | null; section: string | null; subject: string | null; exam: string | null; name: NameCandidate | null }

export type CompareTopic =
  | { kind: 'marks'; topic: YearMarks }
  | { kind: 'record'; topic: RecordTopic }
  | { kind: 'day'; topic: DayTopic }
  /** Fees still unpaid at the end of each period. */
  | { kind: 'pending'; topic: { className: string | null; section: string | null } }
  /** One pupil's or teacher's attendance; the name is checked against the records first. */
  | { kind: 'person'; names: NameCandidate[] };

export interface CompareQuestion {
  /** Empty when only the periods were named: the person is asked what to compare. */
  topics: CompareTopic[];
  /** The later period, then the earlier one. */
  now: When;
  before: When;
  /** The earlier month was cut to the days of the running one, so that both cover the same number. */
  trimmed: boolean;
  /** It also asks why, which counting cannot answer. */
  partial: boolean;
}

export interface EarlierComparison {
  record: RecordTopic | null;
  day: DayTopic | null;
  pending?: { className: string | null; section: string | null } | null;
  marks?: YearMarks | null;
  when: When | null;
  /** Set when the last answer was itself a comparison. */
  against: When | null;
}

const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर';
const DAYS = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday|ravivar|somvar|mangalvar|budhvar|guruvar|veervar|shukravar|shukrawar|shanivar|रविवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार';
const DAYS_HI: Record<string, string> = { 'रविवार': 'sunday', 'सोमवार': 'monday', 'मंगलवार': 'tuesday', 'बुधवार': 'wednesday', 'गुरुवार': 'thursday', 'शुक्रवार': 'friday', 'शनिवार': 'saturday' };

const EDGE = String.raw`(?<=^|\s)`;
export const PERIOD = new RegExp(`${EDGE}(?:${[
  String.raw`(?:the )?(?:week|month) before last`, String.raw`(?:the )?(?:week|month|one) before(?! last)`,
  'day before yesterday', 'day after tomorrow',
  String.raw`(?:last|past|previous|next) \d{1,3} (?:days?|din)`, String.raw`\d{1,3} (?:days?|din) (?:ago|back|before|pehle|pahle|पहले)`,
  '(?:this|is|last|previous|past|next|agle|coming) (?:week|month)', '(?:this|is|current|last|previous|past) (?:academic |school )?(?:year|session)',
  String.raw`20\d\d-\d\d-\d\d`, String.raw`\d{1,2}/\d{1,2}(?:/20\d\d)?`,
  String.raw`\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:${MONTHS})`, String.raw`(?:${MONTHS}) \d{1,2}(?:st|nd|rd|th)?`, `(?:${MONTHS})`,
  `(?:last )?(?:${DAYS})`, 'yesterday', 'today', 'tomorrow', 'parso', 'kal',
].join('|')})(?=\\s|$|'s)`, 'g');

export const COMPARES = /\b(?:compar\w*|vs|versus|against|difference|tulna|tulnaa|farak|fark|antar|mukab\w*|muqab\w*)\b|तुलना|फ़र्क|फर्क|अंतर|मुकाबल|मुक़ाबल/;
const CHANGED = /\b(?:increas\w*|improv\w*|decreas\w*|dropped|drop|fell|fallen|gone (?:up|down)|went (?:up|down)|better|worse|badh\w*|badha|ghat\w*)\b|बढ़|बढ़|घट/;
/** "than last week", "last week se zyada": more and less only compare when they lean on a period. */
const MORE = String.raw`(?:more|less|fewer|higher|lower|zyada|jyada|kam)`;
export const ASKING = /(?<![\p{L}\p{M}])(?:compar\w*|chang(?:e|ed|es|ing)|बदल\S*|vs|versus|against|difference|between|tulnaa?|farak|fark|antar|m[uo][kq]ab\w*|increased?|improved?|decreased?|dropped|drop|fell|fallen|gone (?:up|down)|went (?:up|down)|better|worse|badh\w*|ghat\w*|than|average|avg|percent(?:age)?|with|week|month|year|session|saal|academic|karo|karke|kar|karna|kijiye|please|do|iss?|this|same|as|of|end|or|ya|have|has|did|much|by|over|तुलना|फ़र्क|फर्क|अंतर|मुकाबले|मुक़ाबले|मुकाबला|बढ़\S*|बढ़\S*|घट\S*|करो|करके|करें|कर|कीजिए|करना|दो|इस|या|से|बीच|औसत|प्रतिशत|हफ़्ता|हफ्ता|महीना|साल|वर्ष|सप्ताह|before|one)(?![\p{L}\p{M}])/giu;
export const WHY = /\b(?:why|reasons?|kyon|kyun|kyu)\b|क्यों/gi;
/** "Is attendance improving?", "attendance trend": this week against last week. */
const TREND = /\btrend\b|\bimprov\w*\b|\bgetting (?:better|worse)\b|\b(?:badh|ghat) (?:rahi|raha|rahe)\b|(?:बढ़|बढ़|घट|सुधर) (?:rahi|raha|rahe)/;
export const JOINS = /^\s*(?:ok(?:ay)?[\s,]+)?(?:and|also|what\s+about|how\s+about|aur|phir|और|फिर)(?=\s)/i;

/** One wording for every way of saying two periods in one breath. */
export function spellOut(t: string): string {
  t = t.replace(/\bsaal\b|वर्ष/g, 'year').replace(/\biss? (?=year)/g, 'this ').replace(/\b(?:pichh?l[aei]) (?=year)/g, 'last ')
    .replace(/\b(this|is|last|previous) (and|or|vs|versus|to|with) (this|last|previous) year\b/g, '$1 year $2 $3 year').replace(/\b(this|last) year (vs|versus|to|than|or|and|with) (this|last)(?! year)\b/g, '$1 year $2 $3 year')
    .replace(/\byear (?:on|over|vs) year\b/g, 'this year vs last year');
  const and = '(?:and|or|aur|ya|या|vs|versus|with|to|than|se|against|on|over|dar|दर|ke mukable|ke मुकाबले|ki tulna me|ki तुलना me)';
  return t
    .replace(/\b(?:iss|current)(?= (?:week|month))/g, 'this')
    .replace(/(week|month)-(?:on|over|to|by)-\1/g, '$1 vs $1')
    .replace(/(?:हफ़्ता|हफ्ता|हफ़्तों|हफ्तों)/g, 'week').replace(/पिछला/g, 'last').replace(/परसो(?=\s|$)/g, 'parso')
    .replace(/\blast (?:to|se) last (week|month)\b/g, '$1 before last')
    // "week on week", "month vs month"
    .replace(new RegExp(String.raw`(?<!(?:this|is|last|previous|past|next|agle|coming) )\b(week|month) ${and} \1\b`, 'g'), 'this $1 vs last $1')
    // "this and last week", "last vs this month"
    .replace(new RegExp(String.raw`\b(this|is|last|previous) (${and}) (?:the )?(this|is|last|previous) (week|month)\b`, 'g'), '$1 $4 $2 $3 $4')
    // "this week or last", "this month se last wale"
    .replace(new RegExp(String.raw`\b(this|is|last|previous) (week|month) (${and}) (?:the )?(this|last|previous)(?: one| wale| wala)?(?! (?:week|month|\d|${DAYS}))(?=\s|$)`, 'g'), '$1 $2 $3 $4 $2')
    .replace(new RegExp(Object.keys(DAYS_HI).join('|'), 'g'), (d) => DAYS_HI[d]);
}

const lengthOf = (w: When) => (w.kind === 'day' ? 1 : Math.round((Date.parse(w.to) - Date.parse(w.from)) / 86400000) + 1);
const start = (w: When) => (w.kind === 'day' ? w.date : w.from);
const end = (w: When) => (w.kind === 'day' ? w.date : w.to);
const same = (a: When, b: When) => start(a) === start(b) && end(a) === end(b);
const monthEnd = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).toISOString().slice(0, 10);
const isMonth = (w: When, today: string) => w.kind === 'range' && w.from.endsWith('-01') && w.from.slice(0, 7) === w.to.slice(0, 7) && (w.to === monthEnd(w.from) || w.to === today);

const isYear = (w: When) => w.kind === 'range' && /^(?:this|last) year$|^the year before$/.test(w.label.en);
/** School years run April to March, unless the school's settings say otherwise (the answer checks). */
function schoolYear(today: string, back: number): When {
  const y = Number(today.slice(0, 4)) - (today.slice(5, 7) < '04' ? 1 : 0) - back;
  const to = `${y + 1}-03-31`;
  return { kind: 'range', from: `${y}-04-01`, to: to > today ? today : to, label: back === 0 ? { en: 'this year', hi: 'इस साल' } : back === 1 ? { en: 'last year', hi: 'पिछले साल' } : { en: 'the year before', hi: 'उससे पहले के साल' } };
}

/** The period just before this one, of the same kind. */
function prior(w: When, today: string): When {
  if (isYear(w)) return schoolYear(today, w.kind === 'range' && w.label.en === 'this year' ? 1 : 2);
  if (w.kind === 'day') return { kind: 'day', date: shiftDays(w.date, -1) };
  if (isMonth(w, today)) {
    const to = shiftDays(w.from, -1);
    const from = `${to.slice(0, 7)}-01`;
    const name = (locale: string) => new Date(`${from}T12:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { kind: 'range', from, to, label: w.label.en === 'this month' ? { en: 'last month', hi: 'पिछले महीने' } : { en: name('en-IN'), hi: name('hi-IN') } };
  }
  const n = lengthOf(w);
  return {
    kind: 'range', from: shiftDays(w.from, -n), to: shiftDays(w.from, -1),
    label: w.label.en === 'this week' ? { en: 'last week', hi: 'पिछले हफ़्ते' } : w.label.en === 'last week' ? { en: 'the week before last', hi: 'उससे पहले के हफ़्ते' }
      : { en: `the ${n} days before`, hi: `उससे पहले के ${n} दिन` },
  };
}

/** Weeks here are the last seven days and the seven before, so both are always the same length. */
export function resolve(snippet: string, today: string, lean: Lean): When | null {
  if (/ (?:year|session)$/.test(snippet)) return schoolYear(today, /^(?:last|previous|past)/.test(snippet) ? 1 : 0);
  const back = /(week|month) before last/.exec(snippet);
  if (back) return prior(resolve(`last ${back[1]}`, today, lean)!, today);
  const when = resolveWhen(/^may$/.test(snippet) ? 'in may' : snippet, today, lean);
  return when?.kind === 'range' && when.label.en === 'last 7 days' && /week/.test(snippet)
    ? { ...when, label: { en: 'this week', hi: 'इस हफ़्ते' } } : when;
}

/** The running day, week or month to hold a past one against. */
function current(w: When, today: string): When | null {
  if (w.kind === 'day') return { kind: 'day', date: today };
  if (isYear(w)) return schoolYear(today, 0);
  if (isMonth(w, today)) return resolve('this month', today, 'past');
  return lengthOf(w) === 7 ? resolve('this week', today, 'past') : null;
}

/** Two classes, or girls and boys, set against each other are a different comparison. */
const RIVALS = [
  /\bclass \d{1,2} ?[a-k]? (?:and|aur|or|ya|या|vs|versus|with|se|to|than) (?:class )?\d{1,2}(?! (?:day|din))/, /\b\d{1,2}[ -]?[a-k] (?:and|aur|or|ya|या|vs|versus|with|se|to|than) (?:class )?\d{1,2}[ -]?[a-k]\b/,
  /\b(?:girls?|ladk(?:i|iyan|iyon))\b.*\b(?:boys?|ladk(?:e|on))\b|\bboys?\b.*\bgirls?\b/, /\bstudents\b.*\bteachers?\b|\bteachers?\b.*\bstudents\b/,
];

export function topicsOf(core: string, today: string): CompareTopic[] | null {
  const t = normalize(core).text;
  const raw = core.toLowerCase();
  if (NOT_A_LOOKUP.test(t) || NOT_A_LOOKUP.test(raw)) return null;
  const slots = readSlots(core, today);
  const klass = { className: slots.className, section: slots.section };
  const records = subjectsOf(t, raw);
  const pending = /\b(?:pending|defaulters?|due|outstanding)\b|बकाया|बाकी/.test(`${t} ${raw}`);
  const fees = (/\bfees?\b|\bcollected\b/.test(t) || /फीस/.test(raw)) && !records.length;
  const attendance = /\b(?:attendance|absent|present|late)\b/.test(t);
  // "Fees not paid" is pending; "collected and pending" is both.
  const unpaid = pending || (fees && /\bnahi\b|\bnot\b|n't\b/.test(t));
  if (unpaid && !records.length && !attendance && (fees || /\bdefaulters?\b/.test(t) || /\boutstanding\b|\bdues\b|बकाया/.test(raw))) {
    if (slots.nameCandidates.some((n) => n.honorific || /[A-Z]/.test(n.text))) return null;
    const topic: CompareTopic = { kind: 'pending', topic: klass };
    return pending && /\bcollected\b/.test(t) ? [{ kind: 'day', topic: { who: 'students', ask: 'fees', ...klass } }, topic] : [topic];
  }
  if (fees && pending) return null;

  // "attendance and fees this week vs last week": each gets its own comparison.
  if (records.length + Number(/\bfees\b/.test(t)) + Number(attendance) > 1) {
    if (pending || slots.nameCandidates.some((n) => n.honorific)) return null;
    return [
      ...(attendance ? [{ kind: 'day' as const, topic: { who: 'students' as const, ask: 'summary' as const, ...klass } }] : []),
      ...(/\bfees\b/.test(t) ? [{ kind: 'day' as const, topic: { who: 'students' as const, ask: 'fees' as const, ...klass } }] : []),
      ...records.map((subject) => ({ kind: 'record' as const, topic: { subject, ask: 'summary' as const, ...klass, lesson: null, due: false, people: [] } })),
    ];
  }
  // One person's attendance, never the whole school's in its place.
  const named = slots.nameCandidates.filter((n) => n.honorific || /[A-Z]/.test(n.text));
  if (named.length && attendance && !klass.className && !/\b(?:students|teachers|staff)\b/.test(t)) return [{ kind: 'person', names: named }];
  const asked = `${core}${fees && !/\b(?:paid|payers?)\b/.test(t) ? ' fees collected' : ''} last week`;
  const record = readRecordQuestion(asked, today, { record: null, when: null });
  if (record) {
    const { when: _w, followUp: _f, assumedToday: _a, ...topic } = record;
    // "Leave this week vs last week" is the teachers' leave, not the school's holidays.
    if (topic.subject === 'events' && /\bleave\b/.test(t) && !/\bschool\b|\bholidays?\b/.test(t)) return [{ kind: 'record', topic: { ...topic, subject: 'leave', ask: 'summary' } }];
    return topic.due ? null : [{ kind: 'record', topic }];
  }
  const day = readDayQuestion(asked, today, { topic: null, when: null });
  if (day && !day.person) {
    const { when: _w, followUp: _f, ...topic } = day;
    return [{ kind: 'day', topic }];
  }
  return null;
}

/** It names two periods, or sets one against another, whether or not it can be answered. */
export function asksToCompare(message: string): boolean {
  const t = spellOut(normalize(message).text);
  const periods = new Set([...t.matchAll(PERIOD)].map((m) => m[0]).filter((p) => p !== 'may'));
  return !/\btrend\b/.test(t) && periods.size > 0 && (COMPARES.test(t) || /\bthan\b/.test(t));
}

export function readComparison(message: string, today: string, earlier: EarlierComparison): CompareQuestion | null {
  const t = spellOut(normalize(message.replace(/['’]s\b/g, '')).text);
  const found = [...t.matchAll(PERIOD)];
  // "may" is mostly a verb: it is a month only beside another one.
  const months = found.filter((m) => new RegExp(`^(?:${MONTHS})$`).test(m[0]));
  const periods = found.filter((m) => m[0] !== 'may' || months.length > 1);
  const compares = COMPARES.test(t);
  const leans = new RegExp(String.raw`\b(?:than|compared to) (?:the )?(?:${PERIOD.source.replace(EDGE, '')})|(?:${PERIOD.source.replace(EDGE, '')}) se ${MORE}\b`).test(t);
  // "Why is collection lower this month": lower than the month before. Who was away today has its own answer.
  const lowerNow = periods.length === 1 && !!t.match(WHY) && /\b(?:less|lower|fewer|more|higher|kam|zyada|jyada)\b|(?<![\p{L}\p{M}])(?:कम|ज़्यादा|ज्यादा)(?![\p{L}\p{M}])/u.test(t) && !/\b(?:itn[aei]|sabse)\b|इतन|सबसे/.test(t) && !/^(?:so|too) /.test(t.match(WHY)![0]) && !(periods[0][0] === 'today' && /\b(?:absent|attendance|present|late)\b/.test(t));
  // "Why did attendance change this week from last week."
  const whyChanged = periods.length > 0 && !!t.match(WHY) && /\bchang(?:e|ed|es|ing)\b|\bbad(?:l[aei]|al)\b|बदल/.test(t);
  const wants = compares || leans || lowerNow || whyChanged || (CHANGED.test(t) && periods.length > 0);
  const lean: Lean = periods.some((m) => /next|agle|coming|tomorrow/.test(m[0])) ? 'future' : 'past';

  let core = stripWhen(message.replace(/['’]s\b/g, ''))
    .replace(new RegExp(`(?<![a-z])(?:${DAYS})(?![a-z])`, 'gi'), ' ').replace(/(?<![\p{L}\p{M}])(?:पिछला|हफ़्तों|हफ्तों|परसो|saptah|hafta|mahina|dar|दर)(?![\p{L}\p{M}])/gu, ' ')
    .replace(ASKING, ' ');
  if (!/\bsabse\b|सबसे/i.test(core)) core = core.replace(/\b(?:more|less|fewer|higher|lower|zyada|jyada|kam)\b|ज़्यादा|ज्यादा|(?<![\p{L}\p{M}])कम(?![\p{L}\p{M}])/giu, ' ');
  core = core.replace(/\s+/g, ' ').trim();
  const partial = WHY.test(core);
  WHY.lastIndex = 0;
  if (partial) core = core.replace(WHY, ' ').trim();
  // Whether attendance is getting better needs two weeks side by side.
  const trend = !periods.length && TREND.test(t) && /\battendance\b/.test(t);
  if (trend) core = core.replace(/\btrend\b/gi, ' ').trim();
  const bare = isOnlyWhatChanged(core);
  // "और टीचरों की?" after a comparison: the same two periods, for the teachers.
  const coreText = normalize(core).text;
  const who: DayTopic['who'] | null = /\bteachers?\b/.test(coreText) ? 'teachers' : /\bstaff\b/.test(coreText) ? 'staff' : /\bstudents?\b/.test(coreText) ? 'students' : null;
  const onlyWho = !!who && isOnlyWhatChanged(coreText.replace(/\b(?:teachers?|staff|students?)\b/g, ' '));

  // Right after a comparison, "और फीस?" and "कक्षा 7?" are about the same two periods.
  const carries = !periods.length && !!earlier.against && !!earlier.when
    && (onlyWho || (bare && partial) || (bare && !!readSlots(core, today).className) || (!bare && JOINS.test(message)));
  // "How much was pending last month": that day's figure, beside today's. "November's fees" with no past tense may be that month's own fee.
  const owedThen = !wants && periods.length === 1 && /\b(?:pending|defaulters?|outstanding)\b/.test(t) && !NAMES_WORDS.test(t) && !/\b(?:since|from)\b/.test(t)
    && (!new RegExp(`^(?:${MONTHS})$`).test(periods[0][0]) || /\b(?:was|were|tha|thi|the|end of|as on|as of)\b|थी|था|थे/.test(t));
  // "Class average last year": that year's figure, beside this year's.
  const marksWords = /\b(?:marks|results?|scores?|performance|exams?|pass)\b/.test(t);
  const yearly = periods.length > 0 && periods.every((m) => / (?:year|session)$/.test(m[0]));
  const marksThen = yearly && /^(?:last|previous|past)/.test(periods[0][0]) && (marksWords || (/\b(?:average|avg)\b|औसत/.test(t) && !topicsOf(core, today)));
  if (!wants && !carries && !trend && !owedThen && !marksThen && periods.length < 2) return null;
  if (hasQualifiers(core.replace(/\b(?:girls?|boys?|ladk\w+)\b|लड़क\S*/gi, ' ')) || RIVALS.some((re) => re.test(t))) return null;

  // Which two periods.
  const whens: When[] = [];
  let beforeThat = false;
  for (const m of periods) {
    if (/(?:week|month|one) before$/.test(m[0])) { beforeThat = true; continue; }
    const when = resolve(m[0].replace(/^the /, ''), today, lean);
    if (when && !whens.some((w) => same(w, when))) whens.push(when);
  }
  if (whens.length > 2) return null;
  const carried = bare ? earlier.when : null;
  let pair: [When, When] | null = null;
  if (whens.length === 2) {
    // "1 to 10 December" is one stretch of days, not two days to compare.
    const between = t.slice(periods[0].index! + periods[0][0].length, periods[periods.length - 1].index).trim();
    if (!wants && (/^(?:to|se|till|until|tak|through|-)$/.test(between) || /\b(?:from|between)\b|बीच/.test(t))) return null;
    pair = [whens[0], whens[1]];
  } else if (trend) {
    const week = resolve('this week', today, 'past')!;
    pair = [week, prior(week, today)];
  } else if (owedThen) {
    if (!whens.length || end(whens[0]) >= today) return null;
    pair = [{ kind: 'day', date: today }, whens[0]];
  } else if (carries) {
    pair = [earlier.when!, earlier.against!];
  } else if (whens.length === 1) {
    const [w] = whens;
    if (beforeThat) pair = [w, prior(w, today)];
    else if (carried && !same(carried, w) && carried.kind === w.kind) pair = [carried, w];
    else if (end(w) >= today || (carried && same(carried, w))) pair = [w, start(w) > today ? current(w, today) ?? prior(w, today) : prior(w, today)];
    else { const c = current(w, today); pair = [w, c && !same(c, w) ? c : prior(w, today)]; }
  } else if (compares && carried) {
    pair = [carried, prior(carried, today)];
  }
  if (!pair) return null;

  let topics: CompareTopic[] | null;
  const slotsAsked = readSlots(core, today);
  const ofMarks = yearly && (marksWords || (/\b(?:average|avg)\b|औसत/.test(t) && !topicsOf(core, today)));
  if (ofMarks) {
    const names = slotsAsked.nameCandidates;
    // "Riya against the class average last year" is two sides and a year: not answered by either alone.
    if (names.length > 1 || names.some((n) => n.honorific) || (names.length && /\bclass (?:average|avg)\b/.test(t))) return null;
    topics = [{ kind: 'marks', topic: { className: slotsAsked.className, section: slotsAsked.section, subject: slotsAsked.subject, exam: readSlots(message, today).exam, name: names[0] ?? unknownName(message) } }];
  } else if (bare && earlier.marks && (yearly || carries)) {
    topics = [{ kind: 'marks', topic: slotsAsked.className ? { ...earlier.marks, name: null, className: slotsAsked.className, section: slotsAsked.section } : earlier.marks }];
  } else if (onlyWho && carries) {
    const attendance = earlier.day && !['fees', 'payers'].includes(earlier.day.ask) ? earlier.day : null;
    topics = [{ kind: 'day', topic: { who, ask: attendance && !attendance.ask.endsWith('names') ? attendance.ask : 'summary', className: null, section: null } }];
  } else if (bare) {
    const slots = readSlots(core, today);
    const klass = slots.className ? { className: slots.className, section: slots.section } : {};
    // A list is not something to compare; its count is.
    const plain = <A extends string>(ask: A) => (['names', 'present_names', 'payers'].includes(ask) ? (ask === 'payers' ? 'fees' : 'summary') : ask);
    topics = earlier.record ? [{ kind: 'record', topic: { ...earlier.record, ...klass, ask: plain(earlier.record.ask) as RecordTopic['ask'] } }]
      : earlier.day ? [{ kind: 'day', topic: { ...earlier.day, ...klass, ask: plain(earlier.day.ask) as DayTopic['ask'] } }]
        : earlier.pending ? [{ kind: 'pending', topic: { className: earlier.pending.className, section: earlier.pending.section, ...klass } }] : [];
  } else topics = topicsOf(core, today);
  if (!topics || (owedThen && !topics.every((x) => x.kind === 'pending'))) return null;

  let [now, before] = start(pair[0]) >= start(pair[1]) ? pair : [pair[1], pair[0]];
  // "The last seven days" and "last week" read oddly side by side.
  if (now.kind === 'range' && now.label.en === 'last 7 days' && before.kind === 'range' && before.label.en === 'last week') now = { ...now, label: { en: 'this week', hi: 'इस हफ़्ते' } };
  let trimmed = false;
  // Part of a month against a whole one would always look like a fall.
  if (now.kind === 'range' && before.kind === 'range' && isMonth(now, today) && isMonth(before, today) && now.to < monthEnd(now.from)) {
    const to = shiftDays(before.from, lengthOf(now) - 1);
    if (to < before.to) { before = { ...before, to }; trimmed = true; }
  }
  // Fees or attendance up to December are set against last year up to the same day.
  if (now.kind === 'range' && before.kind === 'range' && isYear(now) && isYear(before) && now.label.en === 'this year' && !topics.some((x) => x.kind === 'marks')) {
    const to = `${Number(now.to.slice(0, 4)) - 1}${now.to.slice(4).replace('-02-29', '-02-28')}`;
    if (to < before.to) { before = { ...before, to }; trimmed = true; }
  }
  return { topics, now, before, trimmed, partial };
}
