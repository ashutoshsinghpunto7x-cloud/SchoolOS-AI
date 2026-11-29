import type { PaymentMode } from '@schoolos/types';
import { wordsToDigits } from './parseInvoiceCommand';

// Turns "Rakesh Kumar ki April aur May ki fee collect karo, UPI se" — and later short edits like
// "also June", "discount 200", "mode cheque number 123456" — into commands for the Collect Fee screen.
// Nothing here ever saves or prints: that is always the accountant's own click.

export type FeeHeadKey = 'tuition' | 'admission' | 'examination' | 'transport' | 'hostel' | 'miscellaneous';

export type FeeCmd =
  | { type: 'find'; query: string; cls?: string; section?: string }
  | { type: 'pick'; roll?: string; index?: number }
  | { type: 'back' }
  | { type: 'select'; months?: string[]; heads?: FeeHeadKey[]; all?: boolean; remove?: boolean }
  | { type: 'clear' }
  | { type: 'mode'; mode: PaymentMode }
  | { type: 'ref'; value: string }
  | { type: 'remarks'; value: string }
  | { type: 'paid' | 'discount' | 'fine'; value: number; month?: string };

export interface FeeParseContext {
  /** A student's payment grid is open right now. */
  studentOpen: boolean;
  /** The search list currently shows this many students. */
  results: number;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_WORDS: Record<string, number> = {
  january: 0, jan: 0, 'जनवरी': 0, february: 1, feb: 1, 'फरवरी': 1, march: 2, 'मार्च': 2, april: 3, apr: 3, 'अप्रैल': 3,
  may: 4, 'मई': 4, june: 5, jun: 5, 'जून': 5, july: 6, jul: 6, 'जुलाई': 6, august: 7, aug: 7, 'अगस्त': 7,
  september: 8, sept: 8, sep: 8, 'सितंबर': 8, 'सितम्बर': 8, october: 9, oct: 9, 'अक्टूबर': 9, november: 10, nov: 10,
  'नवंबर': 10, 'नवम्बर': 10, december: 11, dec: 11, 'दिसंबर': 11, 'दिसम्बर': 11,
};
const RANGE_WORDS = new Set(['to', 'till', 'tak', 'through', 'thru', 'se', 'से', 'तक']);

const HEAD_WORDS: Record<string, FeeHeadKey> = {
  tuition: 'tuition', tution: 'tuition', tutions: 'tuition', 'ट्यूशन': 'tuition',
  transport: 'transport', bus: 'transport', van: 'transport', 'ट्रांसपोर्ट': 'transport',
  exam: 'examination', examination: 'examination', 'परीक्षा': 'examination',
  hostel: 'hostel', 'हॉस्टल': 'hostel',
  admission: 'admission', 'एडमिशन': 'admission',
  annual: 'miscellaneous', maintenance: 'miscellaneous', misc: 'miscellaneous', miscellaneous: 'miscellaneous', other: 'miscellaneous',
};

const MODE_RULES: [RegExp, PaymentMode][] = [
  [/sse\s*upi/, 'sse_upi'],
  [/sse\s*online/, 'sse_online'],
  [/\b(upi|gpay|google\s*pay|phonepe|paytm|bhim)\b|यूपीआई/, 'upi'],
  [/\b(online|neft|rtgs|imps|net\s*banking)\b|ऑनलाइन/, 'online'],
  [/\bchallan\b|चालान/, 'challan'],
  [/\b(cheque|check)\b|चेक/, 'cheque'],
  [/\b(dd|demand\s*draft)\b/, 'demand_draft'],
  [/\b(card|swipe)\b|कार्ड/, 'card'],
  [/\bcash\b|कैश|नकद/, 'cash'],
];

const STOP = new Set([
  'collect', 'collection', 'fee', 'fees', 'fess', 'feee', 'of', 'ki', 'ka', 'ke', 'ko', 'lo', 'le', 'lena', 'karo', 'kar', 'do',
  'dijiye', 'kijiye', 'please', 'for', 'the', 'a', 'an', 'student', 'bachche', 'bacche', 'class', 'section', 'pay', 'paid', 'with',
  'by', 'via', 'through', 'se', 'me', 'mein', 'aur', 'and', 'to', 'till', 'tak', 'jama', 'receive', 'received', 'receipt', 'take',
  'open', 'show', 'find', 'search', 'mode', 'discount', 'fine', 'amount', 'on', 'in', 'at', 'also', 'add', 'include', 'apply', 'set',
  'put', 'make', 'change', 'update', 'rupees', 'rupee', 'rupaye', 'rs', 'inr', 'hai', 'hain', 'ho', 'wala', 'wali', 'month',
  'months', 'number', 'num', 'ek', 'is', 'this', 'that', 'now', 'want', 'need', 'i', 'us', 'ye', 'yeh', 'sirf', 'only', 'bhi', 'next',
  'के', 'की', 'का', 'को', 'से', 'में', 'और', 'फीस', 'शुल्क', 'जमा', 'करो', 'कर', 'दो', 'लो', 'लिए', 'क्लास',
]);

const deva2ascii = (s: string) => s.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
const titleCase = (s: string) => s.replace(/\S+/g, (w) => w[0].toUpperCase() + w.slice(1));

/** "5k", "2 hazar", "twenty five hundred" → plain digits so amounts can be read off. */
function normaliseNumbers(raw: string): string {
  const s = deva2ascii(raw.toLowerCase())
    .replace(/[₹,]/g, '')
    .replace(/(\d+(?:\.\d+)?)\s*(hazaar|hazar|hajar|thousand|k|हज़ार|हजार)(?=\s|$)/g, (_m, n) => String(Math.round(Number(n) * 1000)))
    .replace(/(\d+(?:\.\d+)?)\s*(lakh|lac|लाख)(?=\s|$)/g, (_m, n) => String(Math.round(Number(n) * 100000)));
  return wordsToDigits(s);
}

export const FEE_INTENT = /\bfees?\b|\bfess\b|फीस|शुल्क/i;
const INVOICE_INTENT = /\b(invoice|voucher|expense)\b|इनवॉइस|इन्वॉइस|वाउचर/i;

/** True for "collect Rakesh's fee"-style requests, false for the existing "make an invoice" ones. */
export const isFeeIntent = (text: string) => FEE_INTENT.test(text) && !INVOICE_INTENT.test(text);

export const WANTS_SAVE = /\b(print|save|submit|approve|confirm|finali[sz]e|generate receipt)\b|प्रिंट|सेव|सबमिट/i;
export const WANTS_CLOSE = /\b(close|that'?s all|thats all|bas|band karo|exit|goodbye|bye|stop listening)\b|बंद|बस/i;

function monthsIn(tokens: string[]): string[] {
  const idx: { i: number; m: number }[] = [];
  tokens.forEach((t, i) => {
    if (t in MONTH_WORDS) idx.push({ i, m: MONTH_WORDS[t] });
  });
  const out: number[] = [];
  for (let k = 0; k < idx.length; k++) {
    const cur = idx[k];
    const nxt = idx[k + 1];
    const between = nxt ? tokens.slice(cur.i + 1, nxt.i) : [];
    if (nxt && between.length <= 1 && between.every((w) => RANGE_WORDS.has(w))) {
      // April to June → April, May, June (walks the calendar, wrapping Dec → Jan)
      let m = cur.m;
      for (let guard = 0; guard < 12; guard++) {
        out.push(m);
        if (m === nxt.m) break;
        m = (m + 1) % 12;
      }
      k++; // the range's end is already included
    } else {
      out.push(cur.m);
    }
  }
  return [...new Set(out)].map((m) => MONTHS[m]);
}

function headsIn(tokens: string[]): FeeHeadKey[] {
  return [...new Set(tokens.map((t) => HEAD_WORDS[t]).filter(Boolean))];
}

const ORDINALS: Record<string, number> = {
  first: 0, '1st': 0, pehla: 0, pehle: 0, 'पहला': 0, second: 1, '2nd': 1, doosra: 1, dusra: 1, 'दूसरा': 1,
  third: 2, '3rd': 2, teesra: 2, 'तीसरा': 2, fourth: 3, '4th': 3, chautha: 3, fifth: 4, '5th': 4,
};

function amountAfter(text: string, words: RegExp): number | null {
  const m = text.match(new RegExp(`(?:${words.source})\\D{0,16}?(\\d+(?:\\.\\d+)?)|(\\d+(?:\\.\\d+)?)\\s*(?:${words.source})`, 'i'));
  if (!m) return null;
  const n = parseFloat(m[1] ?? m[2]);
  return Number.isFinite(n) ? n : null;
}

const DISCOUNT_W = /discount|concession|chhoot|chhut|off|छूट|डिस्काउंट/;
const FINE_W = /fine|late\s*fee|penalty|jurmana|जुर्माना|फाइन/;
const PAID_W = /paid|paying|pay|received|receive|amount|jama|part\s*payment|partial|de\s*raha|de\s*rahe|dega|degi|dene|diya|bhar\s*raha|भुगतान|जमा/;

export function parseFeeCommand(raw: string, ctx: FeeParseContext): FeeCmd[] {
  const text = raw.trim();
  if (!text) return [];
  // "6-B" would be split by the number-word pass, so spell it out first.
  const norm = normaliseNumbers(text.replace(/\b(\d{1,2}|[ivx]{1,4})\s*[-–]\s*([a-e])\b/gi, 'class $1 section $2'));
  const lower = norm.replace(/[.,!?]+(?=\s|$)/g, '');
  const tokens = lower.split(/\s+/).filter(Boolean);
  const cmds: FeeCmd[] = [];

  // Go back to the search list for a different student.
  if (/\b(another|next|new|different|dusre|dusra)\s+(student|bachcha|bacha)\b|\bchange\s+student\b/.test(lower)) {
    return [{ type: 'back' }];
  }
  if (ctx.studentOpen && /\b(back|go back|search again)\b/.test(lower) && !FEE_INTENT.test(lower)) return [{ type: 'back' }];

  // ── Picking one of several search results ("first one", "roll 12") ────────────────────────────
  if (!ctx.studentOpen && ctx.results > 1) {
    const ord = tokens.find((t) => t in ORDINALS);
    const rollM = lower.match(/\broll\s*(?:no\.?|number)?\s*(\d+)\b/);
    if (ord) return [{ type: 'pick', index: ORDINALS[ord] }];
    if (/\blast\b/.test(lower)) return [{ type: 'pick', index: ctx.results - 1 }];
    if (rollM) return [{ type: 'pick', roll: rollM[1] }];
    const bare = lower.match(/^(?:no\.?|number|#)?\s*(\d{1,3})$/);
    if (bare) return [{ type: 'pick', roll: bare[1] }];
  }

  // ── Class / section while browsing ───────────────────────────────────────────────────────────
  let cls: string | undefined;
  let section: string | undefined;
  let working = lower;
  const clsM =
    working.match(/\bclass\s*(\d{1,2}|[ivx]{1,4}|nursery|lkg|ukg)\s*(?:[-–]|\bsection\b)?\s*([a-e])?\b/) ??
    working.match(/\b(\d{1,2}|[ivx]{1,4})\s*[-–]\s*([a-e])\b/);
  if (clsM) {
    cls = clsM[1];
    section = clsM[2]?.toUpperCase();
    working = working.replace(clsM[0], ' ');
  }
  const secM = working.match(/\bsection\s*([a-e])\b/);
  if (secM) {
    section = secM[1].toUpperCase();
    working = working.replace(secM[0], ' ');
  }

  // ── Fee-line selection ───────────────────────────────────────────────────────────────────────
  const wtokens = working.split(/\s+/).filter(Boolean);
  const months = monthsIn(wtokens);
  const heads = headsIn(wtokens);
  const remove = /\b(remove|hatao|hata|deselect|uncheck|nikal|nikaal|without|except|exclude|हटाओ)\b|हटा/.test(working);
  const wantsAll = /\b(all|saari|saare|sabhi|sab|everything|pending|dues?)\b/.test(working) && !months.length && !/\b(discount|fine)\b/.test(working);
  const hasDiscount = amountAfter(working, DISCOUNT_W);
  const hasFine = amountAfter(working, FINE_W);
  const clearAll = /\b(clear|reset|start over|unselect|uncheck all|sab hatao)\b/.test(working);

  const mText = working.replace(/\b(ref(?:erence)?|txn|transaction|utr|cheque|check|dd|card|challan)\s*(?:no\.?|number|num|#)?\s*[:-]?\s*[a-z0-9]{4,}/g, ' ');

  // ── Name for the search (only when no student is open yet) ───────────────────────────────────
  const nameTokens = wtokens.filter(
    (t) =>
      !STOP.has(t) &&
      !(t in MONTH_WORDS) &&
      !(t in HEAD_WORDS) &&
      !(t in ORDINALS) &&
      !RANGE_WORDS.has(t) &&
      !/^\d+(\.\d+)?$/.test(t) &&
      !/^(upi|gpay|phonepe|paytm|bhim|online|neft|rtgs|imps|cash|cheque|check|dd|card|swipe|challan|sse|remove|hatao|clear|reset|all|saari|sab|sabhi|print|save|ok|okay|yes|haan|no|nahi|ref|reference|txn|utr|remarks?|notes?|late|penalty|concession|chhoot|off|jurmana|draft|demand|google|pay)$/.test(t),
  );
  const looksLikeFollowUp = !!(months.length || heads.length || hasDiscount || hasFine || clearAll || wantsAll);
  const canFind = !ctx.studentOpen
    ? nameTokens.length > 0 || !!cls
    : FEE_INTENT.test(lower) && nameTokens.length > 0 && !looksLikeFollowUp;
  if (canFind) {
    if (ctx.studentOpen) cmds.push({ type: 'back' });
    cmds.push({ type: 'find', query: titleCase(nameTokens.join(' ')), cls, section });
  }

  if (clearAll) cmds.push({ type: 'clear' });
  else if (months.length || heads.length || wantsAll) {
    // "discount 200 april" names a month as the *target*, not as something new to add.
    cmds.push({ type: 'select', months: months.length ? months : undefined, heads: heads.length ? heads : undefined, all: wantsAll || undefined, remove: remove || undefined });
  }

  // ── Payment mode / reference / remarks ───────────────────────────────────────────────────────
  const modeHit = MODE_RULES.find(([re]) => re.test(working));
  if (modeHit) cmds.push({ type: 'mode', mode: modeHit[1] });
  const refM = working.match(/\b(?:ref(?:erence)?|txn|transaction|utr|cheque|check|dd|card|challan)\s*(?:no\.?|number|num|#)?\s*[:-]?\s*([a-z0-9]{4,})\b/);
  if (refM && /\d/.test(refM[1])) cmds.push({ type: 'ref', value: refM[1].toUpperCase() });
  const remM = text.match(/^(?:remarks?|notes?|comments?)\s*[:-]?\s+(.+)$/i);
  if (remM) cmds.push({ type: 'remarks', value: remM[1].trim() });

  // ── Amounts ──────────────────────────────────────────────────────────────────────────────────
  const targetMonth = months.length === 1 ? months[0] : undefined;
  if (hasDiscount !== null) cmds.push({ type: 'discount', value: hasDiscount, month: targetMonth });
  if (hasFine !== null) cmds.push({ type: 'fine', value: hasFine, month: targetMonth });
  if (ctx.studentOpen || cmds.length) {
    const stripped = mText.replace(/(?:discount|concession|chhoot|off|fine|penalty|late\s*fee)\D{0,16}?\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:discount|concession|chhoot|off|fine|penalty)/g, ' ');
    // "3200 ko 2000 karo" / "2000 hi lo": no "paid" word, so the amount actually being paid is the LAST number said.
    // With a month named and only one number ("June 2026") the number is ambiguous, so it is left alone.
    const nums = stripped.match(/\d+(?:\.\d+)?/g) ?? [];
    const lastNum = ctx.studentOpen && nums.length > 0 && (nums.length > 1 || !months.length) ? parseFloat(nums[nums.length - 1]) : null;
    const paid =
      amountAfter(stripped, PAID_W) ??
      (/^\s*(?:rs\.?\s*)?(\d+(?:\.\d+)?)\s*$/.test(stripped) ? parseFloat(stripped) : null) ??
      lastNum;
    if (paid !== null && paid > 0) cmds.push({ type: 'paid', value: paid, month: targetMonth });
  }

  return cmds;
}

/** Spoken summary of what a command did — used for the assistant's activity log. */
export function describeFeeCmd(c: FeeCmd): string {
  switch (c.type) {
    case 'find': return `Searching ${c.query || 'class ' + (c.cls ?? '')}`.trim();
    case 'pick': return 'Opening that student';
    case 'back': return 'Back to student search';
    case 'select': {
      const what = [c.months?.join(', '), c.heads?.join(', '), c.all ? 'all dues' : ''].filter(Boolean).join(' · ');
      return `${c.remove ? 'Unticked' : 'Ticked'} ${what || 'fees'}`;
    }
    case 'clear': return 'Cleared all ticks';
    case 'mode': return `Payment mode → ${c.mode.replace('_', ' ').toUpperCase()}`;
    case 'ref': return `Reference no. → ${c.value}`;
    case 'remarks': return 'Remarks added';
    case 'paid': return `Paid → ₹${c.value.toLocaleString('en-IN')}`;
    case 'discount': return `Discount → ₹${c.value.toLocaleString('en-IN')}`;
    case 'fine': return `Fine → ₹${c.value.toLocaleString('en-IN')}`;
  }
}
