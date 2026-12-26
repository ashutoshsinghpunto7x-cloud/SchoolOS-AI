// ── Reading a question about what happened on a day (pure, no database) ──────
// Visitors, homework, birthdays, enquiries, leave, events, expenses and lesson
// ticks, for any day or period. day-question.ts does the same for attendance and
// fees collected. Between them no "today only" answer stands in for another day.

import { normalize } from './nlu/normalize';
import { readSlots, type NameCandidate } from './nlu/slots';
import { resolveWhen, type Lean, type When } from './nlu/when';
import { NAMES_WORDS, isOnlyWhatChanged } from './day-question';

export type RecordSubject = 'visitors' | 'homework' | 'birthdays' | 'enquiries' | 'leave' | 'events' | 'expenses' | 'plan';
export type RecordAsk = 'summary' | 'count' | 'names' | 'missing' | 'holiday';

export interface RecordTopic {
  subject: RecordSubject;
  ask: RecordAsk;
  className: string | null;
  section: string | null;
  /** School subject, for homework ("maths homework"). */
  lesson: string | null;
  /** Homework to be handed in on the day, rather than given on it. */
  due: boolean;
  /** Possible names of people in the question; checked against the records before use. */
  people: NameCandidate[];
}

export interface RecordQuestion extends RecordTopic {
  when: When;
  followUp: boolean;
  /** The question named no day, so today is assumed. */
  assumedToday: boolean;
}

/** Each subject is permission-checked, logged and followed up under its long-standing intent. */
export const RECORD_INTENT: Record<RecordSubject, string> = {
  visitors: 'VISITORS_TODAY', homework: 'HOMEWORK_STATUS', birthdays: 'BIRTHDAYS_TODAY', enquiries: 'TODAYS_ENQUIRIES',
  leave: 'TEACHERS_ON_LEAVE', events: 'UPCOMING_EVENTS', expenses: 'EXPENSE_SUMMARY', plan: 'PLAN_COMPLIANCE',
};

/** Subjects whose plain form ("homework?", "any birthdays?") means today. The others have their own wider answer. */
const TODAY_BY_DEFAULT = new Set<RecordSubject>(['visitors', 'homework', 'birthdays', 'plan']);
/** "कल किसका जन्मदिन है" is about tomorrow. */
const LOOKS_AHEAD = new Set<RecordSubject>(['birthdays', 'leave', 'events']);

/** Requests to do or open something, and records waiting for approval: other paths own these. */
export const NOT_A_LOOKUP = /\b(?:send|bhej\w*|remind\w*|message|whatsapp|assign|approve\w*|reject\w*|cancel\w*|add|create|schedule|announce|declare|update|edit|delete|remove|open|kholo|draft|write|likho|call|notify|inform|notice|move|shift|postpone|rakho|lagao|page|screen|register|log|calendar|template)\b|भेज|खोल|याद दिल|घोषित|जोड़|डिलीट|रजिस्टर/;
const PAST = /\b(?:was|were|did|had|yesterday|last|previous|ago|tha|thi|hua|hui|hue|aaya|aayi|aaye|gaya|gayi|gaye|mila|diya)\b|\bthe\s*[?.!]*$|था|थे|थी|हुआ|हुई|पिछल|बीते/;

const COUNT = /\b(?:how many|how much|kitne|total|count|number of)\b|कितन/;
const NONE = /\b(?:not|nahi|no homework|without|missing|didn'?t|hasn'?t|haven'?t)\b|नहीं|बिना/;

export function subjectsOf(t: string, raw: string): RecordSubject[] {
  const found: RecordSubject[] = [];
  const student = /\bstudents?\b/.test(t);
  const onLeave = /\bon leave\b|\bleave (?:par|pe|me)\b/.test(t) || (/\bleave\b/.test(t) && /\b(?:kaun|who|which|teachers?|staff)\b/.test(t));
  if (/\bvisitors\b|\bvisited\b|\bmilne\b|\bgate pass\b/.test(t)) found.push('visitors');
  if (/\bhome\s?work\b|\bgrih\s?karya\b|होम वर्क|गृह कार्य/.test(t)) found.push('homework');
  if (/\bbirthday\b|\bbirth day\b|\bborn on\b|जन्म दिन|बर्थ डे/.test(t)) found.push('birthdays');
  if (/\benquiry\b/.test(t) && !/\bfollow\s?up\b|\bdocuments?\b|\bstatus\b|\bpending\b/.test(t)) found.push('enquiries');
  if (/\bexpense\b/.test(t) && !/\bpending\b|\bpurchase/.test(t)) found.push('expenses');
  if (/\btick\w*\b|टिक/.test(t) || (/\b(?:lesson|academic) plans?\b|लेसन प्लान|पाठ योजना/.test(t) && (NONE.test(t) || /\b(?:completed?|poora|poori|done|followed)\b/.test(t)))) found.push('plan');
  if (onLeave && !student && !/\b(?:requests?|pending|chahiye|lena|dena|apply)\b/.test(t)) found.push('leave');
  // "कल छुट्टी है क्या": the school's holiday, nobody's leave.
  else if ((/\b(?:events?|functions?|holidays?|ptm|celebration)\b/.test(t)
    || (/\bleave\b/.test(t) && !student && !/\b(?:requests?|pending|chahiye|lena|dena|apply|days?|my)\b/.test(t))
    || (/\bschool\b/.test(t) && /\b(?:closed|open|band|khula|khulega)\b|बंद|खुल/.test(`${t} ${raw}`)))) found.push('events');
  return found;
}

/** Two subjects at once need more than one lookup, so they are nobody's here (see ask-back.ts). */
export function subjectOf(t: string, raw: string): RecordSubject | null {
  const found = subjectsOf(t, raw);
  return found.length === 1 ? found[0] : null;
}

function askOf(subject: RecordSubject, t: string): RecordAsk {
  if (subject === 'events' && (/\b(?:holidays?|leave|closed|open|band|khula|khulega)\b|बंद|खुल/.test(t)) && !/\b(?:which|kaun|list|upcoming|events?)\b/.test(t)) return 'holiday';
  if ((subject === 'homework' || subject === 'plan') && NONE.test(t)) return 'missing';
  if (COUNT.test(t)) return 'count';
  return NAMES_WORDS.test(t) || /\bkis\b/.test(t) ? 'names' : 'summary';
}

/** What the last answer was about, however it was given. */
export interface EarlierRecord { record: (RecordTopic & { when: When }) | null; when: When | null }

const JOINS = /^\s*(?:ok(?:ay)?[\s,]+)?(?:and|also|what\s+about|how\s+about|aur|phir|और|फिर)(?=\s)/i;

export function readRecordQuestion(message: string, today: string, earlier: EarlierRecord): RecordQuestion | null {
  const t = normalize(message).text;
  const raw = message.toLowerCase();
  if (NOT_A_LOOKUP.test(t) || NOT_A_LOOKUP.test(raw)) return null;
  const slots = readSlots(message, today);
  const subject = subjectOf(t, raw);

  if (!subject) {
    // "और परसों", "नाम?", "class 7?", "कितने?" after one of these answers.
    const prev = earlier.record;
    if (!prev || !isOnlyWhatChanged(message)) return null;
    const lean: Lean = (prev.when.kind === 'day' ? prev.when.date : prev.when.to) > today || (LOOKS_AHEAD.has(prev.subject) && !PAST.test(raw) && (prev.when.kind === 'day' ? prev.when.date : prev.when.to) >= today) ? 'future' : 'past';
    const when = resolveWhen(message, today, lean);
    const asks: RecordAsk | null = COUNT.test(t) ? 'count' : NAMES_WORDS.test(t) || NAMES_WORDS.test(raw) ? (prev.ask === 'missing' ? 'missing' : 'names') : null;
    if (!when && !asks && !slots.className) return null;
    return {
      ...prev, when: when ?? prev.when, ask: asks ?? prev.ask, followUp: true, assumedToday: false,
      className: slots.className ?? prev.className, section: slots.className ? slots.section : prev.section,
    };
  }

  // Absent and on leave together is an attendance question; day-question.ts gives both.
  if (subject === 'leave' && /\b(?:absent|present|attendance|late)\b/.test(t)) return null;
  const due = subject === 'homework' && /\bdue\b|\bsubmit\w*\b|\bjama\b|\btak\b|जमा|तक/.test(raw);
  const past = PAST.test(raw) || PAST.test(t);
  const lean: Lean = due || (LOOKS_AHEAD.has(subject) && !past) ? 'future' : 'past';
  // "और होमवर्क?" after yesterday's visitors is yesterday's homework.
  const carried = JOINS.test(message) ? earlier.when : null;
  const named = resolveWhen(message, today, lean) ?? carried;
  // A person's own birthday needs no day: "when is Aarav's birthday".
  if (!named && !TODAY_BY_DEFAULT.has(subject)) return null;
  const when = named ?? { kind: 'day' as const, date: today };
  return {
    subject, ask: askOf(subject, t), className: slots.className, section: slots.section, lesson: slots.subject,
    // Homework "for tomorrow" is what is due then.
    due: due || (subject === 'homework' && when.kind === 'day' && when.date > today),
    people: slots.nameCandidates, when, followUp: false, assumedToday: !named,
  };
}
