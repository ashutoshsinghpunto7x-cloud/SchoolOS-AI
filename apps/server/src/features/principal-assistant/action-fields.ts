import { z } from 'zod';

// Field types for approval cards. A card's fields are typed and spoken by people, so these
// accept what a person writes ("Period 3", "9:30", "Approve", an emptied date) and still
// refuse what cannot be real (31 February, 25:00).

const isRealDate = (v: string): boolean => {
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const blankToMissing = (v: unknown) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v);
/** "9:30" → "09:30". */
const padTime = (v: unknown) => (typeof v === 'string' && /^\d:\d{2}$/.test(v.trim()) ? `0${v.trim()}` : v);

const DATE = z.string({ invalid_type_error: 'Please choose a date' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Please choose a date').refine(isRealDate, 'That date does not exist');
const TIME = z.string({ invalid_type_error: 'Please choose a time' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Please choose a time, such as 10:30');

/** A date that is always there; an emptied box goes back to the standard one. */
export const dateField = (standard: () => string) => z.preprocess(blankToMissing, DATE.default(standard));
export const optionalDate = z.preprocess(blankToMissing, DATE.optional());
export const timeField = (standard: string) => z.preprocess((v) => padTime(blankToMissing(v)), TIME.default(standard));
export const optionalTime = z.preprocess((v) => padTime(blankToMissing(v)), TIME.optional());

/** The card shows "Period 2", so an edited field comes back as text. 0 means "not given". */
export const optionalPeriod = z.preprocess(
  (v) => {
    const given = blankToMissing(v);
    return typeof given === 'string' ? Number(/\d+/.exec(given)?.[0] ?? NaN) : given;
  },
  z.number({ invalid_type_error: 'Please give the period as a number, such as 3' }).int()
    .min(0, 'Please give the period as a number, such as 3').max(20, 'There is no such period').default(0),
);

/** Which of several matching records was tapped. */
export const pickField = z.string().trim().max(400).default('');

/** Only a real yes counts: the text "false" must not empty a timetable period. */
export const yesNo = z.preprocess((v) => (typeof v === 'string' ? /^(true|yes|haan|1)$/i.test(v.trim()) : v ?? undefined), z.boolean().default(false));

const SAME_AS: Record<string, string> = {
  approved: 'approve', yes: 'approve', accept: 'approve', accepted: 'approve', ok: 'approve', haan: 'approve', manzoor: 'approve',
  rejected: 'reject', no: 'reject', decline: 'reject', declined: 'reject', refuse: 'reject', nahi: 'reject',
  selected: 'select', hire: 'select', review: 'review', 'on hold': 'hold', cancelled: 'cancel', canceled: 'cancel', move: 'reschedule', important: 'high',
};

/** One of a few words, in whatever case it was typed. */
export function wordField<T extends string>(words: readonly [T, ...T[]], standard: T) {
  return z.preprocess((v) => {
    if (typeof v !== 'string') return v ?? undefined;
    const low = v.trim().toLowerCase();
    if ((words as readonly string[]).includes(low)) return low;
    const same = SAME_AS[low];
    return same && (words as readonly string[]).includes(same) ? same : low;
  }, z.enum(words, { errorMap: () => ({ message: `Please choose ${words.filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' or $1')}` }) }).default(standard as never));
}
