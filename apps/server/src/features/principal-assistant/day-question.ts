// ── Reading a question about a particular day (pure, no database) ────────────
// Attendance, late arrivals and fees collected on a day other than "today".
// The ready-made answers elsewhere only know today, so without this a question
// about yesterday was answered with today's figure.

import { normalize } from './nlu/normalize';
import { readSlots } from './nlu/slots';
import { resolveWhen, stripWhen, type When } from './nlu/when';

export type Who = 'students' | 'teachers' | 'staff' | 'both';
export type Ask = 'absent' | 'present' | 'names' | 'late' | 'percent' | 'summary' | 'lowest' | 'highest' | 'unmarked' | 'fees'
  /** Who came, and who paid: the names behind "present" and "fees". */
  | 'present_names' | 'payers';

export interface DayTopic {
  who: Who;
  ask: Ask;
  className: string | null;
  section: string | null;
  gender?: 'female' | 'male' | null;
  /** One named teacher, when the question is about them. */
  person?: string;
}

export interface DayQuestion extends DayTopic {
  when: When;
  /** The question only names what changed ("और परसों", "names?") and leans on the one before. */
  followUp: boolean;
}

/** "Why is attendance low today": today's figures, with who is behind them. Other questions about today have their own answer. */
export function readWhyToday(message: string, today: string): DayQuestion | null {
  const when = resolveWhen(message, today);
  if (when && !(when.kind === 'day' && when.date === today)) return null;
  const q = readDayQuestion(`${stripWhen(message)} yesterday`, today, { topic: null, when: null });
  if (!q || q.person || q.gender || ['fees', 'payers'].includes(q.ask) || !['students', 'both'].includes(q.who)) return null;
  return { ...q, who: 'students', when: { kind: 'day', date: today } };
}

/** What the last answer was about, for answers given by the older built-in paths. */
export const TOPIC_BY_INTENT: Record<string, Pick<DayTopic, 'who' | 'ask'>> = {
  STUDENT_ABSENT_COUNT: { who: 'students', ask: 'absent' }, STUDENT_PRESENT_COUNT: { who: 'students', ask: 'present' },
  ATTENDANCE_PERCENTAGE: { who: 'students', ask: 'percent' }, ABSENT_STUDENTS_LIST: { who: 'students', ask: 'names' },
  TEACHER_ATTENDANCE: { who: 'teachers', ask: 'summary' }, TEACHER_ABSENT_COUNT: { who: 'teachers', ask: 'absent' },
  ABSENT_TEACHERS_LIST: { who: 'teachers', ask: 'names' }, ATTENDANCE_SUMMARY: { who: 'both', ask: 'summary' },
  LATE_STAFF: { who: 'staff', ask: 'late' }, HIGHEST_ATTENDANCE_CLASS: { who: 'students', ask: 'highest' },
  LOWEST_ATTENDANCE_CLASS: { who: 'students', ask: 'lowest' }, FEE_COLLECTION_PERIOD: { who: 'students', ask: 'fees' },
};

const ATTENDANCE = /\b(?:attendance|present|absent|came|aaye|aaya|aayi|aayenge|attend\w*|come)\b|आएं|आएंग|आएग|आयेंग/;
const LATE = /\blate\b|\bder\s+se\b|देर\s+से|लेट/;
const FEES_IN = /\bfees?\b.*\b(?:collected|collection|received|aayi|aaya|jama)\b|\b(?:collected|collection|received)\b.*\bfees?\b|\btotal\s+collection\b|\bcollection\b.*\b(?:kitn\w+)\b|फीस.*(?:आई|आयी|आए|जमा)/;
/** Other subjects, or changes to records: not this handler's business. */
const ELSEWHERE = /\b(?:marks?|results?|exam|test|homework|timetable|salary|expense|visitors?|enquir\w*|birthday|substitut\w*|leave|trend|below|less than|remind|send|message|assign|approve|reject|add|create|update|edit|delete|open|kholo|bhejo)\b|भेज|खोल/;
const TEACHERS = /\bteachers?\b|शिक्षक|टीचर|अध्यापक/;
const STAFF = /\bstaff\b|\bemployees?\b|\bpeons?\b|\bdrivers?\b|कर्मचारी/;
const STUDENTS = /\bstudents?\b|\bgirls?\b|\bboys?\b|\bclass\b|\bsection\b|छात्र|बच्च|विद्यार्थी/;
/** A question about many people, so a stray capitalised word is not somebody's name. */
const ABOUT_MANY = /\b(?:how many|how much|who|which|list|names?|naam|kitne|kitni|kaun|total|count|students|teachers|staff|school|attendance)\b|कितन|कौन|नाम/;

/** Words that carry no subject of their own in a follow-up. */
const FILLER = new Set((
  'and or also then what about how same for of on the a an in ok okay so please now just only show tell give me them they their those these all '
  + 'aur phir bhi toh to tha the thi ka ki ke ko mein me par batao dikhao wale wala tak se din day date '
  + 'who were was are is names name naam list kaun kitne kitni how many much total '
  + 'और फिर भी तो था थे थी का की के को में पर बताओ बताइए दिखाओ वाले दिन नाम सूची लिस्ट कौन कितने कितनी कुल क्या है हैं उनके उनका उनकी सब सभी '
  + 'class section कक्षा क्लास why kyon kyun kyu क्यों'
).split(' '));

const genderOf = (s: string): 'female' | 'male' | null =>
  /\bgirls?\b|\bladk(?:i|iyan|iya|iyon)\b|लड़कि/i.test(s) ? 'female' : /\bboys?\b|\bladk(?:e|a|on)\b|लड़क/i.test(s) ? 'male' : null;
/** "और टीचर?", "and students?": the same day, about someone else. */
const WHO_WORD = /^(?:students?|teachers?|staff|girls?|boys?|bachche|bacche|शिक्षक|टीचर|छात्र|बच्चे|लड़के|लड़कियाँ|लड़कियां|स्टाफ)$/i;

export const NAMES_WORDS = /\b(?:names?|naam|list|who|kaun)\b|नाम|कौन|लिस्ट|सूची/i;

/** The names behind the last answer: who was late after "late", who paid after "fees", and only otherwise who was absent. */
const NAMES_AFTER: Partial<Record<Ask, Ask>> = { late: 'late', fees: 'payers', payers: 'payers', present: 'present_names', present_names: 'present_names', unmarked: 'unmarked' };

export const isOnlyWhatChanged = (message: string): boolean =>
  stripWhen(message).toLowerCase().replace(/[?.!,।]/g, ' ').split(/\s+/).filter(Boolean)
    .every((w) => FILLER.has(w) || WHO_WORD.test(w) || /^\d{1,2}(?:st|nd|rd|th|वीं)?-?[a-k]?$/.test(w) || /^[a-k]$/.test(w));

function askOf(t: string, raw: string): Ask {
  if (/\b(?:not (?:been )?(?:marked|taken)|haven'?t (?:marked|taken)|unmarked|nahi (?:mark|lagi|lagai))\b|(?:दर्ज )?नहीं (?:लगी|लगाई|लगा|भरी|ली)|दर्ज नहीं/.test(`${t} ${raw}`)) return 'unmarked';
  if (LATE.test(t) || LATE.test(raw)) return 'late';
  if (/\bclass\b|कक्षा|क्लास/.test(t + raw) && /\b(?:which|kis|kaun)\b|किस|कौन/.test(t + raw)) {
    if (/\b(?:lowest|least|worst|sabse kam)\b|सबसे कम/.test(t + raw)) return 'lowest';
    if (/\b(?:highest|most|best|sabse zyada)\b|सबसे (?:ज़्यादा|ज्यादा|अच्छ)/.test(t + raw)) return 'highest';
  }
  const notCome = /\babsent\b|\bnahi\s+(?:aaye|aaya|aayi)\b|\bnot\s+(?:come|came|present)\b/.test(t) || /नहीं\s+आ/.test(raw);
  if (NAMES_WORDS.test(t) || NAMES_WORDS.test(raw)) {
    return !notCome && /\b(?:present|came|aaye|aaya|aayi)\b/.test(t) ? 'present_names' : 'names';
  }
  if (notCome) return 'absent';
  if (/\bpercent|%|\brate\b|प्रतिशत/.test(t + raw)) return 'percent';
  if (/\b(?:present|came|aaye|aaya|aayi)\b/.test(t) && /\b(?:how many|kitne|total|count|number)\b|कितने/.test(t + raw)) return 'present';
  return 'summary';
}

export function readDayQuestion(
  message: string,
  today: string,
  previous: { topic: DayTopic | null; when: When | null },
): DayQuestion | null {
  const t = normalize(message).text;
  const raw = message.toLowerCase();
  const named = resolveWhen(message, today);
  const slots = readSlots(message, today);
  const klass = { className: slots.className, section: slots.section };

  // "और परसों", "what about yesterday", "नाम बताओ", "class 7?" after a day's answer.
  if (previous.topic && isOnlyWhatChanged(message)) {
    const prevWhen = previous.when ?? { kind: 'day' as const, date: today };
    // "क्यों?" after who did not come: the list carries each one's reason.
    const asksWhy = /\bwhy\b|\bky[ou]+n?\b|क्यों/i.test(message);
    if (asksWhy && !(previous.topic.who !== 'students' && ['absent', 'names', 'summary'].includes(previous.topic.ask))) return null;
    const asksNames = asksWhy || NAMES_WORDS.test(message);
    const prevIsOtherDay = prevWhen.kind === 'range' || prevWhen.date !== today;
    // Follow-ups about today's answers without a new day are handled where they always were.
    const about: Who | null = TEACHERS.test(t) || TEACHERS.test(raw) ? 'teachers' : STAFF.test(t) || STAFF.test(raw) ? 'staff'
      : STUDENTS.test(t) && !klass.className ? 'students' : null;
    const gender = genderOf(`${t} ${raw}`);
    if (named || ((prevIsOtherDay || asksWhy || (asksNames && ['fees', 'payers', 'present'].includes(previous.topic.ask))) && (asksNames || klass.className || about || gender))) {
      const prev = previous.topic;
      return {
        when: named ?? prevWhen,
        who: about ?? (gender ? 'students' : prev.who),
        ask: asksNames ? NAMES_AFTER[prev.ask] ?? 'names' : prev.ask,
        gender: gender ?? prev.gender ?? null,
        className: klass.className ?? prev.className,
        section: klass.className ? klass.section : prev.section,
        followUp: true,
      };
    }
  }

  // "और टीचर?" after that day's visitors or homework: did the teachers come.
  if (!previous.topic && previous.when && !named && isOnlyWhatChanged(message) && /^\s*(?:and|also|what\s+about|how\s+about|aur|और)(?=\s)/i.test(message) && (TEACHERS.test(t) || STAFF.test(t) || STUDENTS.test(t))) {
    return { when: previous.when, who: TEACHERS.test(t) ? 'teachers' : STAFF.test(t) ? 'staff' : 'students', ask: 'summary', ...klass, gender: null, followUp: true };
  }

  const fees = FEES_IN.test(t) || FEES_IN.test(raw) || (/\bfees\b.*\bpaid\b|\bpaid\b.*\bfees\b|\bfees\b.*\b(?:di|diya|bhari)\b|फीस (?:दी|भरी)/.test(t) && !/\bnot\b|n't\b|\bnahi\b|\bna\b/.test(t));
  const attendance = ATTENDANCE.test(t) || LATE.test(t) || /उपस्थि|हाज़िर|हाजिर|नहीं आ|आए थे|आये थे|आई थी|आया था|आई थीं/.test(raw)
    || /\b(?:kya hua|what happened)\b/.test(t) || /क्या हुआ/.test(raw);
  if ((!fees && !attendance) || ELSEWHERE.test(/\babsent\b/.test(t) ? t.replace(/\bleave\b/g, ' ') : t) || /भेज|खोल|लगाओ/.test(raw)) return null;
  if (/\b(?:pending|defaulters?|due|baaki)\b|बाकी|बकाया/.test(t + raw) && fees) return null;
  if (!fees && /\bfees?\b|फीस/.test(t + raw)) return null;
  // "और टीचरों की उपस्थिति?" right after another day's answer is about that day.
  const when = named ?? (/^\s*(?:and|also|what\s+about|how\s+about|aur|और|फिर)(?=\s)/i.test(message) ? previous.when : null);
  // Today's questions are answered by the paths that already do it.
  if (!when || (when.kind === 'day' && when.date === today)) return null;
  // "Sunita mam yesterday" is about one teacher; "is Riya present yesterday" about one child.
  const titled = /([A-Za-z]{3,}(?:\s+[A-Z][a-z]+)?|[ऀ-ॿ]{3,})\s+(?:sir|madam|mam|maam|ji|सर|मैम|मैडम|जी)(?=\s|[?.!,।]|$)/i.exec(message)?.[1];
  const teacher = slots.nameCandidates.find((n) => n.honorific)?.text
    ?? (titled && !ABOUT_MANY.test(titled) && !/^(?:kal|yesterday|class|the|and|was|did|कल|परसों|आज|सभी|कोई|कौन)$/i.test(titled) ? titled : undefined);
  if (teacher) return { when, who: 'teachers', ask: 'summary', ...klass, person: teacher, followUp: false };
  if (slots.nameCandidates.length && !ABOUT_MANY.test(t) && !ABOUT_MANY.test(raw)) return null;

  const gender = genderOf(`${t} ${raw}`);
  const who: Who = TEACHERS.test(`${t} ${raw}`) ? 'teachers' : STAFF.test(`${t} ${raw}`) ? 'staff'
    : STUDENTS.test(t) || STUDENTS.test(raw) || klass.className || gender ? 'students' : 'both';
  const ask: Ask = fees ? (NAMES_WORDS.test(t) || NAMES_WORDS.test(raw) || /\bkis\b/.test(t) ? 'payers' : 'fees') : askOf(t, raw);
  return { when, who: ask === 'late' && who !== 'students' && who !== 'teachers' ? 'staff' : who, ask, ...klass, gender, followUp: false };
}
