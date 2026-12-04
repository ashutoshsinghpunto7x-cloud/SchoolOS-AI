import { NAV_ENTRIES } from './dict-nav';
import { SCREEN_ENTRIES } from './dict-screens';
import { RECORD_ENTRIES } from './dict-records';

// English UI string → Hindi. Matching is whole-string only, so names, message
// bodies and other school data stay as typed unless they are themselves a
// standard UI word (a subject such as "Maths", a day, a month).

function parseEntries(block: string, into: Map<string, string>) {
  for (const line of block.split('\n')) {
    const i = line.indexOf('|');
    if (i <= 0) continue;
    into.set(line.slice(0, i).trim(), line.slice(i + 1).trim());
  }
}

const DICT = new Map<string, string>();
[NAV_ENTRIES, SCREEN_ENTRIES, RECORD_ENTRIES].forEach((block) => parseEntries(block, DICT));

const LOWER = new Map<string, string>();
DICT.forEach((hi, en) => {
  const key = en.toLowerCase();
  if (!LOWER.has(key)) LOWER.set(key, hi);
});

const MONTHS: Record<string, string> = {
  Jan: 'जन॰', Feb: 'फ़र॰', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून',
  Jul: 'जुलाई', Aug: 'अग॰', Sep: 'सित॰', Sept: 'सित॰', Oct: 'अक्टू॰', Nov: 'नव॰', Dec: 'दिस॰',
  January: 'जनवरी', February: 'फ़रवरी', March: 'मार्च', April: 'अप्रैल', June: 'जून', July: 'जुलाई',
  August: 'अगस्त', September: 'सितंबर', October: 'अक्टूबर', November: 'नवंबर', December: 'दिसंबर',
};
const WEEKDAYS: Record<string, string> = {
  Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि',
  Sunday: 'रविवार', Monday: 'सोमवार', Tuesday: 'मंगलवार', Wednesday: 'बुधवार',
  Thursday: 'गुरुवार', Friday: 'शुक्रवार', Saturday: 'शनिवार',
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const DAY_RE = Object.keys(WEEKDAYS).sort((a, b) => b.length - a.length).join('|');

// "Fri, 4 Dec", "4 December 2026", "Dec 2026", "Friday, 4 December 2026, 10:00:00"
const DATE_RE = new RegExp(
  `^(?:(?:${DAY_RE}),? )?(?:\\d{1,2} )?(?:${MONTH_RE})\\.?(?: \\d{4})?(?:,? (?:at )?\\d{1,2}:\\d{2}(?::\\d{2})?(?: ?[ap]m)?)?\\.?$`,
  'i',
);
const DATE_WORD_RE = new RegExp(`\\b(${DAY_RE}|${MONTH_RE})\\b`, 'g');
const translateDate = (s: string) => s.replace(DATE_WORD_RE, (w) => MONTHS[w] ?? WEEKDAYS[w] ?? w);

type Rule = [RegExp, (m: RegExpMatchArray, t: (s: string) => string) => string];

// Strings built from a number or a name, e.g. "89 present", "Class 6 – A".
const RULES: Rule[] = [
  [/^Class (\d{1,2}|Nursery|LKG|UKG)(\s?[-–]\s?([A-Z]))?$/, (m) => `कक्षा ${m[1]}${m[3] ? ` – ${m[3]}` : ''}`],
  [/^Period (\d+)$/, (m) => `पीरियड ${m[1]}`],
  [/^Section ([A-Z])$/, (m) => `सेक्शन ${m[1]}`],
  [/^Round (\d+)$/, (m) => `राउंड ${m[1]}`],
  [/^Roll (\d+)$/, (m) => `रोल ${m[1]}`],
  [/^Page (\d+) of (\d+)$/, (m) => `पृष्ठ ${m[1]} / ${m[2]}`],
  [/^([\d,]+) of ([\d,]+)$/, (m) => `${m[2]} में से ${m[1]}`],
  [/^([\d,]+) total$/, (m) => `कुल ${m[1]}`],
  [/^([\d,]+)% done$/, (m) => `${m[1]}% पूरा`],
  [/^([\d,]+)% complete$/, (m) => `${m[1]}% पूरा`],
  [/^(\d+) days? overdue$/i, (m) => `${m[1]} दिन से बकाया`],
  [/^Was due (.+)$/, (m) => `जमा करने की तारीख़ थी ${translateDate(m[1])}`],
  [/^Due (\d.+)$/, (m) => `अंतिम तारीख़ ${translateDate(m[1])}`],
  [/^Scheduled on (.+)$/, (m) => `निर्धारित: ${translateDate(m[1])}`],
  [/^Upcoming: (.+)$/, (m, t) => `आगामी: ${t(m[1])}`],
  [/^Requested by (.+)$/, (m) => `अनुरोधकर्ता: ${m[1]}`],
  [/^Follow-up: (.+)$/, (m) => `फ़ॉलो-अप: ${translateDate(m[1])}`],
  [/^Delete (.+)$/, (m, t) => `${t(m[1])} हटाएँ`],
  [/^Teacher [—-] (.+)$/, (m, t) => `शिक्षक — ${t(m[1])}`],
  [/^CT · (.+)$/, (m, t) => `कक्षा शिक्षक · ${t(m[1])}`],
  [/^([\d,]+) (.{2,60})$/, (m, t) => {
    const rest = t(m[2]);
    return rest === m[2] ? `${m[1]} ${m[2]}` : `${m[1]} ${rest}`;
  }],
];

function lookup(s: string): string | undefined {
  return DICT.get(s) ?? LOWER.get(s.toLowerCase());
}

function translateCore(s: string, depth: number): string {
  const hit = lookup(s) ?? WEEKDAYS[s] ?? MONTHS[s];
  if (hit !== undefined) return hit;
  if (depth > 3) return s;
  const t = (x: string) => translateCore(x.trim(), depth + 1);

  if (DATE_RE.test(s)) return translateDate(s);

  // Punctuation and icons around a known word: "+ Add", "Class:", "Name *", "Manage →".
  const wrapped = s.match(/^([+←→✓✎•·|—–-]\s*)?(.*?)(\s*(?:[:*?.!…→←·|—–]|\.\.\.|\(\*\)))?$/);
  if (wrapped && (wrapped[1] || wrapped[3]) && wrapped[2] && wrapped[2] !== s) {
    const inner = t(wrapped[2]);
    if (inner !== wrapped[2]) {
      const tail = wrapped[3] ?? '';
      return `${wrapped[1] ?? ''}${inner}${tail.trim() === '.' ? '।' : tail}`;
    }
  }

  // "Subjects (3)" / "Details (optional)"
  const paren = s.match(/^(.+?)\s*\(([^()]*)\)$/);
  if (paren) {
    const a = t(paren[1]);
    const b = t(paren[2]);
    if (a !== paren[1] || b !== paren[2]) return `${a} (${b})`;
  }

  // "89 present · 10 absent" — translate each part on its own.
  if (s.includes(' · ')) {
    const parts = s.split(' · ');
    const out = parts.map(t);
    if (out.some((p, i) => p !== parts[i].trim())) return out.join(' · ');
  }

  for (const [re, build] of RULES) {
    const m = s.match(re);
    if (m) return build(m, t);
  }
  return s;
}

/** Hindi for a piece of UI text; returns the input unchanged when unknown. */
export function toHindi(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed || !/[A-Za-z]/.test(trimmed) || trimmed.length > 600) return text;
  const result = translateCore(trimmed, 0);
  if (result === trimmed) return text;
  const lead = text.match(/^\s*/)?.[0] ?? '';
  const trail = text.match(/\s*$/)?.[0] ?? '';
  return `${lead}${result}${trail}`;
}
