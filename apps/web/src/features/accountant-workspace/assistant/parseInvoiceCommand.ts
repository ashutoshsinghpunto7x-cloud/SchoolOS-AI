import type { ExpenseCategory, PaymentMode } from '@schoolos/types';

// Turns a spoken/typed sentence like "Rakesh ko 25000 ka invoice bana do,
// electricity bill ka" into a draft voucher, and understands short edit commands
// ("mode UPI", "amount 3000", "approve") while a draft is open.

export type SimpleMode = 'Cash' | 'UPI' | 'Cheque' | 'Online';

export interface InvoiceDraft {
  payee: string;
  amount: number;
  purpose: string;
  mode: SimpleMode;
}

const STOP = new Set([
  'pay', 'paid', 'give', 'add', 'raise', 'and', 'aur', 'ka', 'ki', 'ke', 'ko', 'a', 'ne', 'se', 'for', 'to', 'of',
  'invoice', 'voucher', 'bana', 'banao', 'dena', 'de', 'do', 'dijiye', 'kar', 'karo', 'karna', 'create', 'make',
  'generate', 'please', 'rupees', 'rupaye', 'rupee', 'rs', 'inr', 'liye', 'lie', 'ek', 'new', 'payment', 'by', 'via',
  'through', 'the', 'mode', 'me', 'mein', 'hai',
  'का', 'की', 'के', 'को', 'से', 'लिए', 'इनवॉइस', 'इन्वॉइस', 'इनवॉयस', 'वाउचर', 'बना', 'बनाओ', 'दो', 'दीजिए', 'करो',
  'कर', 'रुपये', 'रुपए', 'मोड', 'में', 'ने', 'पर', 'एक',
]);

const MODES: Record<string, SimpleMode> = {
  upi: 'UPI', gpay: 'UPI', phonepe: 'UPI', paytm: 'UPI',
  cheque: 'Cheque', check: 'Cheque',
  online: 'Online', neft: 'Online', bank: 'Online', card: 'Online',
  cash: 'Cash', 'कैश': 'Cash', 'चेक': 'Cheque', 'यूपीआई': 'UPI',
};

const NUMW: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MULT: Record<string, number> = { thousand: 1000, lakh: 100000, lac: 100000, lakhs: 100000, crore: 10000000 };

const deva2ascii = (s: string) => s.replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
const titleCase = (s: string) => s.replace(/\S+/g, (w) => w[0].toUpperCase() + w.slice(1));
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "twenty five thousand" -> "25000" */
export function wordsToDigits(s: string): string {
  const out: string[] = [];
  let cur = 0;
  let total = 0;
  let active = false;
  const flush = () => {
    if (active) out.push(String(total + cur));
    cur = 0;
    total = 0;
    active = false;
  };
  for (const raw of s.split(/\s+/).filter(Boolean)) {
    for (const t of raw.split('-')) {
      if (t in NUMW) {
        cur += NUMW[t];
        active = true;
      } else if (t === 'hundred' && active) {
        cur = (cur || 1) * 100;
      } else if (t in MULT && active) {
        total += (cur || 1) * MULT[t];
        cur = 0;
      } else if (t === 'and' && active) {
        continue;
      } else {
        flush();
        out.push(t);
      }
    }
  }
  flush();
  return out.join(' ');
}

interface Segment {
  words: string[];
  prev: string | null;
  next: string | null;
}

/** Runs of meaningful words, each remembering the small word before/after it. */
function segments(tokens: string[]): Segment[] {
  const segs: Segment[] = [];
  let cur: Segment | null = null;
  let prev: string | null = null;
  for (const t of tokens) {
    if (STOP.has(t) || MODES[t]) {
      if (cur) {
        cur.next = t;
        segs.push(cur);
        cur = null;
      }
      prev = t;
    } else {
      if (!cur) cur = { words: [], prev, next: null };
      cur.words.push(t);
    }
  }
  if (cur) segs.push(cur);
  return segs;
}

function normalise(raw: string): string {
  const s = deva2ascii(raw.toLowerCase())
    .replace(/[₹,]/g, '')
    .replace(/(\d+(?:\.\d+)?)\s*(hazaar|hazar|hajar|thousand|k|हज़ार|हजार)(?=\s|$)/g, (_m, n) => String(Math.round(Number(n) * 1000)))
    .replace(/(\d+(?:\.\d+)?)\s*(lakh|lac|लाख)(?=\s|$)/g, (_m, n) => String(Math.round(Number(n) * 100000)));
  return wordsToDigits(s);
}

export function parseInvoiceCommand(raw: string): InvoiceDraft {
  const tokens = normalise(raw).split(/\s+/).filter(Boolean);
  const idx = tokens.findIndex((t) => /^\d+$/.test(t));
  const amount = idx >= 0 ? parseInt(tokens[idx], 10) : 0;
  const before = idx >= 0 ? tokens.slice(0, idx) : tokens;
  const after = idx >= 0 ? tokens.slice(idx + 1) : [];

  let mode: SimpleMode = 'Cash';
  [...before, ...after].forEach((t) => {
    if (MODES[t]) mode = MODES[t];
  });

  // payee = the run just before "ko", else the run after "to/for", else the first run
  const bSegs = segments(before);
  const aSegs = segments(after);
  const isKo = (x: string | null) => x === 'ko' || x === 'को';
  const isTo = (x: string | null) => x === 'to' || x === 'for';
  const payeeSeg = bSegs.find((g) => isKo(g.next)) ?? bSegs.find((g) => isTo(g.prev)) ?? bSegs[0] ?? null;
  const rest = [...bSegs.filter((g) => g !== payeeSeg), ...aSegs].map((g) => g.words.join(' '));
  return {
    payee: titleCase(payeeSeg ? payeeSeg.words.join(' ') : ''),
    amount,
    purpose: cap(rest.join(' ').trim()),
    mode,
  };
}

const APPROVE = /\b(approve|approved|confirm|yes|yep|ok|okay|haan|han|ha|theek|sahi|generate|go ahead|kar do|karo)\b|हाँ|हां|ठीक|सही|मंजूर|कन्फर्म/i;
const CANCEL = /\b(cancel|no|nahi|nahin|stop|discard|reject|ruk|rukiye|band)\b|नहीं|रद्द|कैंसिल|रुको|बंद/i;

export const isCancel = (text: string) => CANCEL.test(text) && !/\d/.test(text);

export type CardCommand =
  | { type: 'payee'; value: string }
  | { type: 'purpose'; value: string }
  | { type: 'amount'; value: number }
  | { type: 'mode'; value: SimpleMode }
  | { type: 'approve' }
  | { type: 'cancel' }
  | { type: 'none' };

/** Short voice edits while the draft preview is open. */
export function parseCardCommand(text: string): CardCommand {
  const t = text.trim();
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(?:payee|party|name|naam)\s+(.+)$/i))) return { type: 'payee', value: titleCase(m[1]) };
  if ((m = t.match(/^(?:purpose|particulars|reason)\s+(.+)$/i))) return { type: 'purpose', value: cap(m[1]) };
  const num = wordsToDigits(deva2ascii(t.toLowerCase()).replace(/,/g, '')).match(/\d+/);
  if (num && (/amount|rupee|rupaye|change|badal|kar do|कर दो|बदल/i.test(t) || /^[\d\s,]+$/.test(t))) {
    return { type: 'amount', value: parseInt(num[0], 10) };
  }
  const mode = t.toLowerCase().split(/\s+/).map((w) => MODES[w]).find(Boolean);
  if (mode && !CANCEL.test(t)) return { type: 'mode', value: mode };
  if (CANCEL.test(t)) return { type: 'cancel' };
  if (APPROVE.test(t)) return { type: 'approve' };
  return { type: 'none' };
}

export function amountInWords(n: number): string {
  if (!n) return '';
  const a = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
    'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const b = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const two = (x: number) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? '-' + a[x % 10] : ''));
  const three = (x: number) =>
    (x >= 100 ? a[Math.floor(x / 100)] + ' hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
  const out: string[] = [];
  let r = n;
  const cr = Math.floor(r / 1e7); r %= 1e7;
  const lk = Math.floor(r / 1e5); r %= 1e5;
  const th = Math.floor(r / 1e3); r %= 1e3;
  if (cr) out.push(three(cr) + ' crore');
  if (lk) out.push(two(lk) + ' lakh');
  if (th) out.push(two(th) + ' thousand');
  if (r) out.push(three(r));
  return cap(out.join(' ')) + ' rupees only';
}

const MODE_TO_PAYMENT: Record<SimpleMode, PaymentMode> = { Cash: 'cash', UPI: 'upi', Cheque: 'cheque', Online: 'online' };
export const toPaymentMode = (m: SimpleMode): PaymentMode => MODE_TO_PAYMENT[m];

export function guessCategory(purpose: string): ExpenseCategory {
  const p = purpose.toLowerCase();
  if (/electric|bijli|power|light bill/.test(p)) return 'electricity';
  if (/fuel|petrol|diesel|cng/.test(p)) return 'fuel';
  if (/repair|maintenance|plumb|paint|service|mistri/.test(p)) return 'maintenance';
  if (/suppl|stationery|chalk|paper|lab|material|clean/.test(p)) return 'supplies';
  return 'other';
}
