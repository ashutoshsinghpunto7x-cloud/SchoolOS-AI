import type { FeeHead } from '../fees/fee.model';

/** One piece of text in both languages a parent can pick. */
export interface Both {
  hi: string;
  en: string;
}

const MONTHS: Record<string, string> = {
  january: 'जनवरी', february: 'फ़रवरी', march: 'मार्च', april: 'अप्रैल', may: 'मई', june: 'जून',
  july: 'जुलाई', august: 'अगस्त', september: 'सितंबर', october: 'अक्टूबर', november: 'नवंबर', december: 'दिसंबर',
};

const hindiMonth = (month: string) => month.replace(/[A-Za-z]+/g, (w) => MONTHS[w.toLowerCase()] ?? w);

const FEE_HEADS: Record<Exclude<FeeHead, 'miscellaneous'>, Both> = {
  tuition:     { hi: 'फ़ीस', en: 'fee' },
  admission:   { hi: 'एडमिशन फ़ीस', en: 'admission fee' },
  examination: { hi: 'परीक्षा फ़ीस', en: 'exam fee' },
  transport:   { hi: 'बस फ़ीस', en: 'bus fee' },
  hostel:      { hi: 'हॉस्टल फ़ीस', en: 'hostel fee' },
};

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "नवंबर की फ़ीस" / "November fee". Custom heads come from the office as typed,
 *  so their Hindi is looked up by the caller. */
export function feeLabel(
  fee: { feeHead: FeeHead; customHead?: string; month?: string },
  hindiOf: (label: string) => string = (s) => s,
): Both {
  const head: Both = fee.feeHead === 'miscellaneous'
    ? (fee.customHead ? { hi: hindiOf(fee.customHead), en: fee.customHead } : { hi: 'अन्य फ़ीस', en: 'other fee' })
    : FEE_HEADS[fee.feeHead];
  const month = fee.month?.trim();
  return month
    ? { hi: `${hindiMonth(month)} की ${head.hi}`, en: `${capital(month)} ${head.en}` }
    : { hi: head.hi, en: capital(head.en) };
}

// ── Fees ─────────────────────────────────────────────────────────────────────

export interface UnpaidFee {
  _id: string;
  studentId: string;
  balance: number;
  dueDate: Date | string;
}

export interface PaymentShare {
  feeRecordId: string;
  studentId: string;
  amount: number;
}

const paise = (rupees: number) => Math.round(rupees * 100);

/** Spreads an amount over unpaid fees, oldest due date first. Counts in paise so
 *  the shares always add up to exactly what the parent pays. */
export function splitAmount(amount: number, fees: UnpaidFee[]): PaymentShare[] {
  let left = paise(amount);
  const shares: PaymentShare[] = [];
  const oldestFirst = [...fees].sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  for (const fee of oldestFirst) {
    if (left <= 0) break;
    const part = Math.min(left, paise(fee.balance));
    if (part <= 0) continue;
    shares.push({ feeRecordId: fee._id, studentId: fee.studentId, amount: part / 100 });
    left -= part;
  }
  return shares;
}

// ── Dates ────────────────────────────────────────────────────────────────────

/** First day (1 April) of the academic year a YYYY-MM-DD day falls in. */
export function academicYearStart(day: string): string {
  const [y, m] = day.split('-').map(Number);
  return `${m >= 4 ? y : y - 1}-04-01`;
}

/** Homework still to be done: due today or later, or given in the last week with no due date. */
export function isOpenHomework(post: { dueDate?: string; createdAt: Date | string }, today: string): boolean {
  if (post.dueDate) return post.dueDate >= today;
  return new Date(post.createdAt).getTime() >= new Date(`${today}T00:00:00+05:30`).getTime() - 7 * 86_400_000;
}
