// ── Which day (or days) is a question about? ─────────────────────────────────
// For questions about what is already recorded (attendance, late arrivals, fees
// collected). "कल" means both yesterday and tomorrow in Hindi: here it is
// yesterday unless the sentence clearly talks about the future.

import { normalize } from './normalize';
import { parseDateRange, shiftDays } from '../date-range';

export type When =
  | { kind: 'day'; date: string }
  | { kind: 'range'; from: string; to: string; label: { en: string; hi: string } };

const MONTH_NAMES: [RegExp, number][] = [
  [/\bjan(?:uary)?\b|जनवरी/, 1], [/\bfeb(?:ruary)?\b|फ़?रवरी/, 2], [/\bmarch\b|मार्च/, 3], [/\bapril\b|अप्रैल/, 4], [/\bmay\b|मई/, 5], [/\bjune?\b|जून/, 6],
  [/\bjuly?\b|जुलाई/, 7], [/\baug(?:ust)?\b|अगस्त/, 8], [/\bsept?(?:ember)?\b|सितम्?ब[ंर]?र?|सितंबर/, 9], [/\boct(?:ober)?\b|अक्टूबर|अक्तूबर/, 10],
  [/\bnov(?:ember)?\b|नवंबर|नवम्बर/, 11], [/\bdec(?:ember)?\b|दिसंबर|दिसम्बर/, 12],
];
const MONTH_WORD = String.raw`(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)`;
const monthNumber = (word: string): number => MONTH_NAMES.find(([re]) => re.test(word))?.[1] ?? 0;

const FUTURE = /\b(?:will|shall|aayenge|aaenge|ayenge|aayega|aayegi|hoga|hogi|honge|rahega|rahenge|next|agle|agli)\b|आएं|आएँ|आएग|आएंग|आयेंग|आयेग|होगा|होगी|होंगे|रहेंग|रहेगा|अगले|अगली/i;
export const talksAboutFuture = (message: string): boolean => FUTURE.test(message);

const pad = (n: number) => String(n).padStart(2, '0');
function dateOf(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Which way a day without a clear tense points: attendance looks back, birthdays and events look ahead. */
export type Lean = 'past' | 'future';

/** A day and month without a year: the latest such day that is not in the future, or the nearest one when looking ahead. */
function recent(today: string, m: number, d: number, lean: Lean = 'past'): string | null {
  const y = Number(today.slice(0, 4));
  if (lean === 'future') {
    const gap = (iso: string) => Math.abs(Date.parse(iso) - Date.parse(today));
    return [y - 1, y, y + 1].map((year) => dateOf(year, m, d)).filter((x): x is string => !!x).sort((a, b) => gap(a) - gap(b))[0] ?? null;
  }
  const thisYear = dateOf(y, m, d);
  return thisYear && thisYear <= today ? thisYear : dateOf(y - 1, m, d);
}

const WEEKDAYS: [RegExp, number][] = [
  [/\bsunday\b|\bravivar\b/, 0], [/\bmonday\b|\bsomvar\b/, 1], [/\btuesday\b|\bmangalvar\b/, 2], [/\bwednesday\b|\bbudhvar\b/, 3],
  [/\bthursday\b|\bguruvar\b|\bveervar\b/, 4], [/\bfriday\b|\bshukr?a?var\b|\bshukrawar\b/, 5], [/\bsaturday\b|\bshanivar\b/, 6],
];

const RANGE_HI: Record<string, string> = {
  'last week': 'पिछले हफ़्ते', 'last 7 days': 'पिछले 7 दिन', 'last month': 'पिछले महीने', 'this month': 'इस महीने',
  'this week': 'इस हफ़्ते', 'next week': 'अगले हफ़्ते', 'next month': 'अगले महीने', 'next 30 days': 'अगले 30 दिन',
};
const range = (from: string, to: string, en: string, hi = RANGE_HI[en] ?? en): When => ({ kind: 'range', from, to, label: { en, hi } });

/** Weeks and months that reach into the future. A week runs Monday to Sunday. */
function rangeAhead(t: string, today: string, lean: Lean): When | null {
  const monday = shiftDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  const [y, m] = today.split('-').map(Number);
  const month = (n: number) => ({ from: new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10), to: new Date(Date.UTC(y, m + n, 0)).toISOString().slice(0, 10) });
  const nextN = /\b(?:next|agle|coming)\s+(\d{1,3})\s+(?:days?|din)\b/.exec(t);
  if (nextN) {
    const n = Math.min(365, Math.max(1, Number(nextN[1])));
    return range(today, shiftDays(today, n - 1), `next ${n} days`, `अगले ${n} दिन`);
  }
  if (/\b(?:next|agle|coming)\s+week\b/.test(t)) return range(shiftDays(monday, 7), shiftDays(monday, 13), 'next week');
  if (/\b(?:next|agle|coming)\s+month\b/.test(t)) return range(month(1).from, month(1).to, 'next month');
  if (lean !== 'future') return null;
  if (/\b(?:this|is)\s+week\b/.test(t)) return range(monday, shiftDays(monday, 6), 'this week');
  if (/\b(?:this|is)\s+month\b/.test(t)) return range(month(0).from, month(0).to, 'this month');
  if (/\bupcoming\b|\baa?ne\s+wal\w+\b|\bcoming\s+(?:up|days?)\b|\bnext\s+(?:birthday|event|holiday|leave)\b/.test(t)) return range(today, shiftDays(today, 29), 'next 30 days');
  return null;
}

export function resolveWhen(message: string, today: string, lean: Lean = 'past'): When | null {
  const raw = message.toLowerCase().replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  const t = `${normalize(raw).text}`;
  const day = (date: string | null): When | null => (date ? { kind: 'day', date } : null);
  const ahead = lean === 'future' || talksAboutFuture(message) ? 1 : -1;

  const coming = rangeAhead(t, today, lean);
  if (coming) return coming;

  const lastN = /\b(?:last|past|previous)\s+(\d{1,3})\s+(?:days?|din)\b/.exec(t);
  if (lastN) {
    const n = Math.min(365, Math.max(1, Number(lastN[1])));
    return range(shiftDays(today, -(n - 1)), today, `last ${n} days`, `पिछले ${n} दिन`);
  }
  const ago = /\b(\d{1,3})\s+(?:days?|din)\s+(?:ago|back|before|pehle|pahle)\b/.exec(t) ?? /(\d{1,3})\s+दिन\s+पहले/.exec(raw);
  if (ago) return day(shiftDays(today, -Number(ago[1])));

  if (/\bday before yesterday\b/.test(t)) return day(shiftDays(today, -2));
  if (/\bday after tomorrow\b/.test(t)) return day(shiftDays(today, 2));
  if (/\bparso\b/.test(t)) return day(shiftDays(today, 2 * ahead));
  if (/\byesterday\b/.test(t)) return day(shiftDays(today, -1));
  if (/\btomorrow\b/.test(t)) return day(shiftDays(today, 1));
  if (/\bkal\b/.test(t)) return day(shiftDays(today, ahead));

  const iso = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(raw);
  if (iso) return day(dateOf(Number(iso[1]), Number(iso[2]), Number(iso[3])));
  const slash = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](20\d\d))?\b/.exec(raw);
  if (slash && !/\bclass\b|कक्षा/.test(raw.slice(Math.max(0, slash.index - 7), slash.index))) {
    const [, d, m, y] = slash;
    return day(y ? dateOf(Number(y), Number(m), Number(d)) : recent(today, Number(m), Number(d), lean));
  }
  const dayMonth = new RegExp(String.raw`(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?${MONTH_WORD}`).exec(raw);
  const monthDay = new RegExp(String.raw`(?:^|\s)${MONTH_WORD}\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)`).exec(raw);
  if (dayMonth) return day(recent(today, monthNumber(dayMonth[2]), Number(dayMonth[1]), lean));
  if (monthDay) return day(recent(today, monthNumber(monthDay[1]), Number(monthDay[2]), lean));
  const tarikh = /\b(\d{1,2})\s*(?:st|nd|rd|th)?\s+(?:tarikh|tareekh|date)\b|(\d{1,2})\s*(?:तारीख|तारिख)/.exec(t) ?? /(\d{1,2})\s*(?:तारीख|तारिख)/.exec(raw);
  if (tarikh) {
    const d = Number(tarikh[1] ?? tarikh[2]);
    const [y, m] = today.split('-').map(Number);
    const here = dateOf(y, m, d);
    if (lean === 'future' && here && here > today) return day(here);
    return day(here && here <= today ? here : dateOf(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1, d));
  }

  // Weeks and months, in any of the three languages (the normalised text is English).
  const period = parseDateRange(t.replace(/\bis (week|month)\b/g, 'this $1'), today);
  if (period && period.label !== 'today' && period.label !== 'yesterday') return range(period.from, period.to, period.label);

  const named = new RegExp(String.raw`(?:^|\s)${MONTH_WORD}(?=\s|[?.!,]|$)`).exec(raw);
  if (named && (named[1] !== 'may' || /\b(?:in|of)\s+may\b/.test(raw)) && named[1] !== 'march past') {
    const m = monthNumber(named[1]);
    const past = recent(today, m, 1)!;
    // Looking ahead, "January" said in December is the coming one.
    const from = lean === 'future' && past.slice(0, 7) < today.slice(0, 7) ? dateOf(Number(past.slice(0, 4)) + 1, m, 1)! : past;
    const last = new Date(Date.UTC(Number(from.slice(0, 4)), m, 0)).getUTCDate();
    const to = `${from.slice(0, 8)}${pad(last)}`;
    const label = (locale: string) => new Date(`${from}T12:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return range(from, to > today && lean !== 'future' ? today : to, label('en-IN'), label('hi-IN'));
  }

  for (const [re, dow] of WEEKDAYS) {
    if (!re.test(t)) continue;
    const now = new Date(`${today}T12:00:00Z`).getUTCDay();
    if (ahead === 1) return day(shiftDays(today, ((dow - now + 7) % 7) || 7));
    const back = (now - dow + 7) % 7;
    return day(shiftDays(today, -(back === 0 && /\blast\b/.test(t) ? 7 : back)));
  }
  if (/\btoday\b|\babhi\b/.test(t)) return day(today);
  return null;
}

/** The message without the words that name a day, for checking what else it asks. */
export function stripWhen(message: string): string {
  return message
    .replace(new RegExp(String.raw`\d{1,2}(?:st|nd|rd|th)?\s*(?:of\s+)?${MONTH_WORD}`, 'gi'), ' ')
    .replace(new RegExp(String.raw`(?<![a-z])${MONTH_WORD}(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?![a-z])`, 'gi'), ' ')
    .replace(/\b(?:day before yesterday|yesterday|today|tomorrow|kal|parso\w*|last|previous|past|next|upcoming|coming|agl[ei]|pich+h?l[ei]|since|this)\b|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?|\d{4}-\d{2}-\d{2}/gi, ' ')
    .replace(/\b(?:\d+\s+)?(?:week|month|days?|din|ago|pehle|hafte|mahine)\b/gi, ' ')
    .replace(/आज|कल|परसों|पिछले|पिछली|अगले|अगली|तारीख|(?:\d+\s+)?(?:हफ़्ते|हफ्ते|महीने|दिन पहले|दिनों)|को(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
