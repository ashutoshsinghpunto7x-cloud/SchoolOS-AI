import { DateRange, parseDateRange } from './date-range';
import { readSlots } from './nlu/slots';
import type { DayTopic } from './day-question';
import type { RecordTopic } from './record-question';
import type { When } from './nlu/when';
import type { Side, SideTopic } from './sides-question';

// ── Structured conversation state (pure logic) ───────────────────────────────
// The assistant used to rely on the last few chat lines and an LLM rewrite of
// short messages. That loses the actual entities ("Aarav", class 6A, "last
// month"), so follow-ups like "in days?" or "what about last month?" had
// nothing concrete to attach to. This module keeps those entities as data and
// resolves follow-ups with plain code first; the LLM rewrite is only a fallback.
// Nothing here touches the database or the network, so it is fully unit-testable.

import type { PupilAsk, PupilRef } from './student-compare';
import type { VersusTopic } from './versus-question';

export type AssistantModule =
  | 'attendance' | 'fees' | 'marks' | 'students' | 'staff' | 'leave' | 'timetable'
  | 'admission' | 'transport' | 'payroll' | 'exams' | 'general';

export interface StudentRef { name: string; className?: string; section?: string }

export interface ConversationState {
  intentId: string | null;
  module: AssistantModule | null;
  topic: string | null;
  lastUserQuery: string | null;
  lastAssistantReply: string | null;
  student: StudentRef | null;
  teacher: { name: string } | null;
  className: string | null;
  section: string | null;
  dateRange: DateRange | null;
  /** Which dataset the last answer came from — a label only, never the records themselves. */
  lastDataset: { intentId: string; label: string } | null;
  pendingAction: { actionId: string } | null;
  /** The last answer was about one day or period; kept only until the next answer about something else. */
  day?: DayTopic & { when: When };
  /** The same for visitors, homework, birthdays and the other day records. */
  record?: RecordTopic & { when: When };
  /** The last answer set `when` against this earlier period. */
  against?: When;
  /** The last answer was about unpaid fees on a day. */
  /** Marks last set against another school year. */
  yearMarks?: import('./compare-question').YearMarks;
  pending?: { className: string | null; section: string | null; when: When };
  /** The last answer set two exams or two periods of one pupil side by side. */
  pupilAsk?: PupilAsk;
  /** The last answer set these people side by side. */
  versus?: { people: PupilRef[]; topics: VersusTopic[]; whens: When[] };
  /** The last answer set these groups side by side. */
  sides?: { sides: Side[]; topics: SideTopic[]; whens: When[] };
  updatedAt: string;
}

export const emptyState = (): ConversationState => ({
  intentId: null, module: null, topic: null, lastUserQuery: null, lastAssistantReply: null,
  student: null, teacher: null, className: null, section: null, dateRange: null,
  lastDataset: null, pendingAction: null, updatedAt: new Date(0).toISOString(),
});

// ── Module detection ─────────────────────────────────────────────────────────

const MODULE_PATTERNS: [AssistantModule, RegExp][] = [
  ['fees', /\bfees?\b|dues?\b|defaulters?|collection|outstanding|फीस|फ़ीस|बकाया/i],
  ['payroll', /\bsalary\b|\bpayroll\b|वेतन|तनख्वाह/i],
  ['marks', /\bmarks?\b|\bscore[ds]?\b|\bresults?\b|\bgrades?\b|\btoppers?\b|\breport card\b|अंक|नंबर|परिणाम/i],
  ['attendance', /attend|\bpresent\b|\babsent\b|\bpresence\b|हाज़िरी|हाजिरी|उपस्थिति|\bhazir/i],
  ['leave', /\bleaves?\b|\bchhutti\b|छुट्टी/i],
  ['timetable', /time\s?table|\bperiods?\b|\bsubstitut|\bfree teachers?\b|टाइमटेबल/i],
  ['admission', /admission|enquir|inquir|एडमिशन/i],
  ['transport', /\bbus(es)?\b|\btransport\b|\broute\b/i],
  ['exams', /\bexams?\b|\bunit test\b|परीक्षा/i],
];

export function detectModule(message: string): AssistantModule | null {
  for (const [mod, re] of MODULE_PATTERNS) if (re.test(message)) return mod;
  return null;
}

const MODULE_BY_INTENT_PREFIX: [RegExp, AssistantModule][] = [
  [/ATTENDANCE|ABSENT|PRESENT|LATE_STAFF/, 'attendance'],
  [/FEE/, 'fees'],
  [/PAYROLL|EXPENSE/, 'payroll'],
  [/TOP_BOTTOM|FAILED|RESULTS/, 'marks'],
  [/LEAVE/, 'leave'],
  [/TEACHER_SCHEDULE|FREE_TEACHERS|SUBSTITUTE/, 'timetable'],
  [/ENQUIR|FOLLOW|ADMISSION|DOCUMENTS/, 'admission'],
  [/TRANSPORT/, 'transport'],
  [/EXAM/, 'exams'],
];

export function moduleForIntent(intentId: string | null): AssistantModule | null {
  if (!intentId) return null;
  return MODULE_BY_INTENT_PREFIX.find(([re]) => re.test(intentId))?.[1] ?? null;
}

// ── Follow-up resolution ─────────────────────────────────────────────────────

const PRONOUN = /\b(him|his|her|hers|he|she|them|their|that student|this student|same (?:student|class|teacher)|the same|that class|that one)\b|\b(uska|uski|uske|usne|usko|unka|unki|unke|unko|unhone|iska|iski|iske|isne|wahi|usi)\b|उसका|उसकी|उसके|उसने|उसको|उनका|उनकी|उनके|उनको|उन्होंने|इसका|इसकी|इसके|इसने/i;
const IN_DAYS = /^(?:and\s+|so\s+)?(?:in\s+days?|(?:in\s+)?number\s+of\s+days|how\s+many\s+days|days\s+(?:wise|mein|me)|din\s+(?:mein|me)|दिनों\s+में|दिन\s+में)\s*\??$/i;
const DETAIL = /\b(detail(?:ed|s)?|full|complete|more|breakdown|in\s+detail)\b|\bshow\s+(?:me\s+)?(?:the\s+)?report\b|\bpoori\b|विस्तार/i;
const OPEN_IT = /^(?:please\s+)?(?:open|go\s+to|take\s+me\s+to|show)\s+(?:it|that|this|the\s+(?:page|screen))\s*\.?$/i;
const FILLER = new Set([
  'and', 'what', 'about', 'how', 'show', 'me', 'for', 'the', 'in', 'of', 'then', 'now', 'also', 'same', 'please', 'give',
  'kya', 'aur', 'ka', 'ke', 'ki', 'ko', 'mein', 'me',
]);

const NAV_BY_MODULE: Partial<Record<AssistantModule, string>> = {
  attendance: 'open attendance',
  fees: 'open fee management',
  leave: 'open leave requests',
  timetable: 'open school timetable',
  admission: 'open admission enquiries',
  students: 'open student directory',
  marks: 'open exams',
  exams: 'open exams',
};

// ── Is this a follow-up at all? ──────────────────────────────────────────────
// A message may use earlier turns only when it visibly leans on one. Without this
// gate a complete question ("Behaviour summary") silently picked up the class or
// teacher asked about earlier, and the answer looked right while being narrower.

/** "and …", "only …", "for 7B", "aur …" — a sentence that continues the previous one. */
const CONTINUATION = /^(?:(?:ok(?:ay)?|so)[\s,]+)?(?:and|also|or|then|only|just|what\s+about|how\s+about|for|in|of|from|with|without|vs|versus|compared|aur|phir|sirf|और|फिर|सिर्फ)(?=\s|[?.!,]|$)|\bbhi\b|भी(?=\s|[?.!,]|$)/i;
/** Points back at something already said. */
const BACK_REFERENCE = /\b(?:it|those|these|ones|same|of\s+them|(?:that|this)\s+(?:class|student|teacher|section|one|exam))\b/i;
/** "Which teachers … their plan": the pronoun refers inside the sentence, not to an earlier turn. */
const OWN_ANTECEDENT = /\b(?:teachers|students|parents|staff|children|classes|everyone|anyone|who|which)\b.*\b(?:their|them|they)\b/i;
/** Questions too short to say what they are about: "who failed?", "names please". */
const BARE_ASK = /^(?:who|whom|which|list|names?|why|when|kaun|kitne|kitni|kyun?|कौन|कितने|कितनी|क्यों)(?=\s|[?.!,]|$)/i;
const BARE_COUNT = /^how\s+(?:many|much)\b/i;
const NAMES_A_SUBJECT = /\b(?:students?|teachers?|staff|parents?|class(?:es)?|exams?|fees?|vehicles?|buses|visitors?|enquir\w*|leaves?|interviews?|tests?|events?|bachch\w*|bache)\b/i;
const CLASS_TOKEN = /^(?:class|sec|section|\d{1,2}(?:st|nd|rd|th)?[a-z]?|[a-z]|nursery|lkg|ukg|prep|kg)$/i;
const ASKED_US_BACK = /\?\s*$|\bplease\s+(?:specify|tell|name|choose)\b|\bwhich\s+one\b|\bdo\s+you\s+mean\b/i;
/** Openings and report names that make a short message a new request rather than an answer. */
const NEW_REQUEST = /^(?:any|who|what|which|how|is|are|do|does|show|give|list|open|send|mark|assign|approve|reject|create|schedule)\b|\b(?:summary|progress|status|trend|forms?|pending|briefing|overview|today)\b/i;

const wordsOf = (message: string): string[] => message.replace(/[?.!,]/g, ' ').split(/\s+/).filter(Boolean);

/** A short reply to a question the assistant has just asked ("Unit Test 1"). */
function answersOurQuestion(message: string, state: ConversationState): boolean {
  return !!state.lastAssistantReply && ASKED_US_BACK.test(state.lastAssistantReply)
    && wordsOf(message).length <= 4 && !message.endsWith('?') && !NEW_REQUEST.test(message);
}

function leansOnEarlierTurn(message: string): boolean {
  const words = wordsOf(message);
  if (words.length <= 1) return true;
  if (CONTINUATION.test(message) || BACK_REFERENCE.test(message)) return true;
  if (PRONOUN.test(message) && !OWN_ANTECEDENT.test(message)) return true;
  if (IN_DAYS.test(message) || OPEN_IT.test(message) || HOW_MUCH.test(message)) return true;
  if (DETAIL.test(message) && words.length <= 8 && !detectModule(message)) return true;
  if (!NAMES_A_SUBJECT.test(message)
    && ((BARE_ASK.test(message) && words.length <= 3) || (BARE_COUNT.test(message) && words.length <= 4))) return true;
  // Only a class, a period or a topic word: "6 A", "last month", "fees?". Naming both a class
  // and a topic ("results of class 7") is already a complete request.
  const rest = stripPeriodWords(message);
  const namesClassAndTopic = rest.some((w) => /^(?:\d|nursery|lkg|ukg|prep|kg$)/i.test(w)) && !!detectModule(message);
  return !namesClassAndTopic && rest.every((w) => CLASS_TOKEN.test(w) || !!detectModule(w));
}

export interface FollowUpResolution {
  /** The message to route/answer — standalone when carry-over happened, otherwise the original text. */
  message: string;
  /** Which state fields were carried into the message (for logging and tests). */
  carried: string[];
  /** The message stands on its own or moved to a different subject, so nothing earlier applies to it. */
  topicChanged: boolean;
  /** True when plain code produced `message`; false means the caller may still try an LLM rewrite. */
  deterministic: boolean;
}

function subjectPhrase(state: ConversationState): string | null {
  if (state.student) {
    const cls = state.student.className ? ` (class ${state.student.className}${state.student.section ?? ''})` : '';
    return `${state.student.name}${cls}`;
  }
  if (state.teacher) return state.teacher.name;
  if (state.className) return `class ${state.className}${state.section ?? ''}`;
  return null;
}

function stripPeriodWords(message: string): string[] {
  return message
    .toLowerCase()
    .replace(/last\s+\d+\s+days?|last\s+month|this\s+month|last\s+week|this\s+week|yesterday|today|previous\s+month|pichle\s+\w+|is\s+\w+/g, ' ')
    .replace(/[?.!,]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !FILLER.has(w));
}

// ── "Show me names" ──────────────────────────────────────────────────────────

const ASKS_FOR_NAMES = /\b(?:names?|naam|lists?|girls|boys|ladkiyan|ladke)\b|नाम|सूची|लिस्ट|^(?:show|give|tell)\s+(?:me\s+)?(?:them\s+)?all\b|^who\s+(?:all\s+)?are\s+(?:they|these|those)\b/i;
/** Words that add no subject of their own; any other word makes the message a request in its own right. */
const NAMES_ASK_WORDS = new Set((
  'show give tell send share see want need i me us can could you please pls ok okay so and also just only now the a an all full complete whole entire '
  + 'name names list lists of their them they these those who are is what in with for to by it that this student students children kids '
  + 'girls boys girl boy ladkiyan ladkiyon ladke ladkon only '
  + 'naam batao bataiye bata dikhao dikhaiye dikha do dijiye de sab sabka sabke sabhi unka unke unki inke inka ke ka ki ko mujhe hai hain bachche bachchon bacchon '
  + 'नाम सूची लिस्ट बताओ बताइए बताइये बता दिखाओ दिखाइए दिखाइये दिखा दो दीजिए दें सब सबका सबके सभी उनके उनका इनके इनका के का की को मुझे भी और है हैं छात्र छात्रों बच्चों पूरी पूरे'
).split(' '));
/** Counts and totals, and the question that lists the people behind them. */
const NAMES_BEHIND: Record<string, string> = {
  STUDENT_ABSENT_COUNT: 'list of absent students today',
  TEACHER_ABSENT_COUNT: 'list of absent teachers today',
  TEACHER_ATTENDANCE: 'list of absent teachers today',
  FEE_SUMMARY: 'fee defaulters list',
  TOTAL_FEES_OUTSTANDING: 'fee defaulters list',
  OVERDUE_FEES_COUNT: 'fee defaulters list',
  ATTENDANCE_SUMMARY: 'list of absent students today',
  ATTENDANCE_PERCENTAGE: 'list of absent students today',
  FEE_COLLECTION_PERCENTAGE: 'fee defaulters list',
};
/** Already lists of people: asking again means "all of them", not the shortened list. */
const LISTS_PEOPLE = new Set([
  'ABSENT_STUDENTS_LIST', 'ABSENT_TEACHERS_LIST', 'LOW_ATTENDANCE_STUDENTS', 'FEE_DEFAULTERS', 'FAILED_STUDENTS', 'TOP_BOTTOM_STUDENTS',
  'PENDING_FOLLOWUPS', 'TODAYS_ENQUIRIES', 'DOCUMENTS_PENDING', 'TEACHERS_ON_LEAVE', 'LATE_STAFF', 'BIRTHDAYS_TODAY', 'PENDING_LEAVE_REQUESTS',
]);

function isNamesAsk(message: string): boolean {
  const words = wordsOf(message.toLowerCase().replace(/[।'’]/g, ' '));
  return words.length <= 10 && ASKS_FOR_NAMES.test(message) && words.every((w) => NAMES_ASK_WORDS.has(w));
}

/** The full question behind "show me names", or null when the last answer has no people behind it. */
function namesQuestion(state: ConversationState, message = ''): string | null {
  const id = state.intentId ?? '';
  // "show girls" / "only boys" after a class count: that half of the class.
  const gender = /\b(?:girls?|ladkiy\w*)\b/i.test(message) ? 'girls' : /\b(?:boys?|ladk(?:e|on))\b/i.test(message) ? 'boys' : null;
  if (gender) return state.className && !state.student && !state.teacher ? `class ${state.className}${state.section ?? ''} ${gender} list` : null;
  if (NAMES_BEHIND[id]) return NAMES_BEHIND[id];
  if (LISTS_PEOPLE.has(id) && state.lastUserQuery) return `${state.lastUserQuery.replace(/\s*\bfull list$/, '')} full list`;
  if (state.className && !state.student && !state.teacher) return `class ${state.className}${state.section ?? ''} name list`;
  return null;
}

// ── "and class 7?" ───────────────────────────────────────────────────────────

const CLASS_IN_QUERY = /\bclass\s+(?:\d{1,2}(?:st|nd|rd|th)?|nursery|lkg|ukg|prep|kg|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*-?\s*[a-k]\b|\s+section\s+[a-z]\b)?|\b\d{1,2}\s?-?[a-k]\b/i;
const ONLY_A_CLASS = /^(?:(?:ok(?:ay)?|so|and|aur|also|now|same|only|just|sirf|what\s+about|how\s+about|for|of|in)[\s,]+)*(?:class\s*)?(\d{1,2}|nursery|lkg|ukg|prep|kg)(?:st|nd|rd|th)?(?:\s*-?\s*(?:section\s+)?([a-k]))?(?:\s+(?:ka|ki|ke|bhi|also|too|please|batao|dikhao))*\s*[?.!]*$/i;
const ONLY_A_SECTION = /^(?:(?:ok(?:ay)?|so|and|aur|also|now|same|what\s+about|how\s+about|for|of|in)[\s,]+)*sec(?:tion)?\s+([a-k])(?:\s+(?:ka|ki|ke|bhi|also|too|please|batao|dikhao))*\s*[?.!]*$/i;

// ── Short follow-ups that name only what changed ─────────────────────────────

const HOW_MUCH = /^(?:(?:so|and|aur|to)\s+)?(?:(?:in\s+)?total(?:\s+(?:amount|kitna|kitne|how\s+m(?:any|uch)))?|how\s+(?:many|much)(?:\s+(?:in\s+)?(?:total|all|pending|due|is\s+(?:left|due|pending)))?|(?:kul\s+)?kitn[aei](?:\s+(?:baa?ki|pending))?(?:\s+(?:hai|hain))?|कुल|(?:कुल\s+)?कितन[ाेी](?:\s+(?:बाकी|बाक़ी))?(?:\s+(?:है|हैं))?)\s*[?.!।]*$/i;
const TOPIC_ONLY: [AssistantModule, RegExp][] = [
  ['marks', /^(?:marks?|results?|scores?|number|अंक|मार्क्स|नंबर)$/i], ['fees', /^(?:fees?|dues|फीस|फ़ीस)$/i], ['attendance', /^(?:attendance|hazri|haziri|उपस्थिति|हाज़िरी|हाजिरी)$/i],
];
const JOINING = /^(?:(?:ok(?:ay)?|so)[\s,]+)?(?:and|also|what\s+about|how\s+about|aur|और)\s+/i;
const ENDING = /\s+(?:ka|ki|ke|bhi|also|too|please|batao|dikhao|का|की|के|भी|बताओ)(?=\s|$)|[?.!,।]+/gi;

/** "and marks" about the pupil just discussed, "and Priya Nair" about someone else, "how many" about the list just shown. */
function onlyWhatChanged(message: string, state: ConversationState, today: string): { message: string; carried: string[] } | null {
  const id = state.intentId ?? '';
  if (HOW_MUCH.test(message)) {
    if (state.student && (state.module === 'fees' || /baa?ki|pending|due|left|बाक/i.test(message))) return { message: `fees of ${subjectPhrase(state)}`, carried: ['student', 'module'] };
    if (state.lastUserQuery && (LISTS_PEOPLE.has(id) || NAMES_BEHIND[id])) return { message: state.lastUserQuery, carried: ['lastQuestion'] };
    return null;
  }
  const joined = JOINING.test(message);
  const rest = message.replace(JOINING, ' ').replace(ENDING, ' ').trim();
  const topic = TOPIC_ONLY.find(([, re]) => re.test(rest))?.[0];
  if (topic && state.student) return { message: `${topic} of ${subjectPhrase(state)}`, carried: ['student'] };
  if (topic && joined && state.className && topic !== state.module) {
    return { message: topic === 'fees' ? `fee defaulters of ${subjectPhrase(state)}` : `${topic} of ${subjectPhrase(state)}`, carried: ['class'] };
  }

  // "and class 7" after one pupil's attendance: the class, not a pupil of that name in class 7.
  if (joined && state.student && state.module && !detectModule(rest) && /^(?:class|कक्षा|क्लास)\s/i.test(rest)) {
    const s = readSlots(rest, today);
    if (s.className && !s.nameCandidates.length) return { message: `${state.module} of class ${s.className}${s.section ?? ''}`, carried: ['module'] };
  }

  // "list of absent students" → "only class 8"
  const cls = ONLY_A_CLASS.exec(message);
  if (cls && !state.student && !state.className && state.lastUserQuery && LISTS_PEOPLE.has(id)) {
    return { message: `${state.lastUserQuery} class ${cls[1]}${cls[2]?.toUpperCase() ?? ''}`, carried: ['lastQuestion'] };
  }

  // A name and nothing else after "and" / "what about": the same question about that person.
  const before = state.student?.name ?? state.teacher?.name;
  if (joined && before && state.lastUserQuery && !detectModule(rest) && !NAMES_A_SUBJECT.test(rest)) {
    const s = readSlots(`${rest} sir`, today);
    if (s.nameCandidates.length === 1 && s.nameCandidates[0].text.toLowerCase() === rest.toLowerCase()) {
      if (state.student) return state.module ? { message: `${state.module} of ${rest}`, carried: ['module'] } : null;
      const again = state.lastUserQuery.replace(new RegExp(before.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), rest);
      return again === state.lastUserQuery ? null : { message: again, carried: ['lastQuestion'] };
    }
  }
  return null;
}

/** The previous question asked again for another class or section. */
function sameQuestionForClass(message: string, state: ConversationState): string | null {
  if (!state.className || state.student || !state.lastUserQuery || !CLASS_IN_QUERY.test(state.lastUserQuery)) return null;
  const cls = ONLY_A_CLASS.exec(message);
  const sec = cls ? null : ONLY_A_SECTION.exec(message);
  if (!cls && !sec) return null;
  const target = cls ? `class ${cls[1]}${cls[2]?.toUpperCase() ?? ''}` : `class ${state.className}${sec![1].toUpperCase()}`;
  return state.lastUserQuery.replace(CLASS_IN_QUERY, target);
}

export function resolveFollowUp(rawMessage: string, state: ConversationState, today: string): FollowUpResolution {
  const message = rawMessage.trim();
  const unchanged = (topicChanged = false): FollowUpResolution => ({ message, carried: [], topicChanged, deterministic: false });
  const words = message.split(/\s+/).filter(Boolean);

  // "Show me names" after "Class 6 has 44 students" → the names behind that answer.
  if (isNamesAsk(message)) {
    const question = namesQuestion(state, message);
    return question
      ? { message: question, carried: ['lastAnswer'], topicChanged: false, deterministic: true }
      : unchanged();
  }

  const answering = answersOurQuestion(message, state);
  if (!answering && !leansOnEarlierTurn(message)) return unchanged(true);

  if (!state.module && !state.student && !state.className && !state.teacher) return unchanged();

  const short = onlyWhatChanged(message, state, today);
  if (short) return { ...short, topicChanged: false, deterministic: true };

  const newModule = detectModule(message);
  const hasPronoun = PRONOUN.test(message);
  // A teacher's name goes where the pronoun stood: "his timetable" → "teacher Rahul Verma's timetable".
  if (hasPronoun && state.teacher && !state.student && words.length <= 12) {
    const who = `teacher ${state.teacher.name}`;
    const ask = (q: string): FollowUpResolution => ({ message: q, carried: ['teacher'], topicChanged: false, deterministic: true });
    if (/^(?:is|was)\s+(?:he|she)\s+(?:on\s+leave|here|in|away)\b/i.test(message)) return ask(`is ${who} present today`);
    if (/\b(?:class(?:es)?|periods?|schedule|time\s?table|teach(?:es|ing)?)\b/i.test(message) && !/\b(?:attendance|assign|move|clear|mark)\b/i.test(message)) return ask(`${who}'s timetable`);
    const named = message
      .replace(/\b(?:his|her)\b(?=\s+[a-z])/i, `${who}'s`).replace(/\b(?:he|she|him|her|they|them)\b/i, who)
      .replace(/\b(?:uska|uski|uske|unka|unki|unke)\b|उसका|उसकी|उसके|उनका|उनकी|उनके/i, `${who}'s`);
    if (named !== message) return { message: named, carried: ['teacher'], topicChanged: false, deterministic: true };
  }
  const range = parseDateRange(message, today);
  const topicChanged = !answering && !!newModule && !!state.module && newModule !== state.module && !hasPronoun;
  if (topicChanged) return unchanged(true);

  const subject = subjectPhrase(state);
  const mod = newModule ?? state.module;
  const rangeLabel = (range ?? state.dateRange)?.label;

  // "7 A" / "class 7 A" / "section B" in reply to student disambiguation OR module follow-up (e.g. "6 A" after today's attendance)
  const classSectionReply = message.match(
    /^(?:class\s*)?(\d{1,2}|nursery|lkg|ukg|prep|kg)(?:th|st|nd|rd)?(?:\s*[-]?\s*([a-z]))?$/i,
  );
  const sectionOnlyReply = message.match(/^(?:sec(?:tion)?\s*)([a-z])$/i);
  if (state.student && (classSectionReply || (sectionOnlyReply && state.student.className))) {
    const cls = classSectionReply ? classSectionReply[1] : state.student.className!;
    const sec = (classSectionReply?.[2] ?? sectionOnlyReply?.[1])?.toUpperCase();
    const modPrefix = mod ? `${mod} of ` : 'show me ';
    const secPart = sec ? sec : '';
    return {
      message: `${modPrefix}${state.student.name} class ${cls}${secPart}`,
      carried: ['student', ...(mod ? ['module'] : [])],
      topicChanged: false,
      deterministic: true,
    };
  }
  if (!state.student && mod && classSectionReply) {
    const cls = classSectionReply[1];
    const sec = classSectionReply[2]?.toUpperCase();
    const secPart = sec ? ` section ${sec}` : '';
    const per = rangeLabel ? ` for ${rangeLabel}` : '';
    return {
      message: `${mod} for class ${cls}${secPart}${per}`,
      carried: ['module', ...(rangeLabel ? ['dateRange'] : [])],
      topicChanged: false,
      deterministic: true,
    };
  }

  const otherClass = sameQuestionForClass(message, state);
  if (otherClass) return { message: otherClass, carried: ['lastQuestion'], topicChanged: false, deterministic: true };

  // "open it" / "open that" → the screen for the module we were just discussing.
  if (OPEN_IT.test(message) && mod && NAV_BY_MODULE[mod]) {
    return { message: NAV_BY_MODULE[mod]!, carried: ['module'], topicChanged: false, deterministic: true };
  }

  // "in days?" → the real present/absent day counts for the same subject and period.
  if (IN_DAYS.test(message) && state.module === 'attendance' && subject) {
    const per = rangeLabel ? ` for the ${rangeLabel}` : '';
    return {
      message: `${subject} attendance in days — actual present days and absent days${per}`,
      carried: ['student/class', 'module', ...(rangeLabel ? ['dateRange'] : [])],
      topicChanged: false,
      deterministic: true,
    };
  }

  // "what about last month?" — keep the subject and module, change only the period.
  if (range && words.length <= 6 && stripPeriodWords(message).length === 0 && mod && subject) {
    const noun = mod === 'attendance' ? 'attendance' : mod === 'marks' ? 'marks' : mod === 'fees' ? 'fees' : mod;
    return {
      message: `${noun} of ${subject} for ${range.label}`,
      carried: ['student/class', 'module'],
      topicChanged: false,
      deterministic: true,
    };
  }

  // "show me the detailed report" — same subject, same period, fuller output.
  if (DETAIL.test(message) && words.length <= 8 && mod && subject && !newModule) {
    const per = rangeLabel ? ` for the ${rangeLabel}` : '';
    return {
      message: `detailed ${mod} report of ${subject}${per}, include the individual dates`,
      carried: ['student/class', 'module', ...(rangeLabel ? ['dateRange'] : [])],
      topicChanged: false,
      deterministic: true,
    };
  }

  // "what about his attendance?" — a pronoun: attach the remembered person to the new ask.
  if (hasPronoun && subject && words.length <= 12) {
    const per = range ? ` for the ${range.label}` : '';
    return {
      message: `${message.replace(PRONOUN, '').replace(/\s+/g, ' ').trim()} — regarding ${subject}${per}`,
      carried: ['student/class'],
      topicChanged: false,
      deterministic: true,
    };
  }

  return unchanged();
}

// ── State update after an answered turn ──────────────────────────────────────

export interface TurnOutcome {
  /** The resolved (standalone) message that was actually answered. */
  message: string;
  reply: string;
  intentId: string | null;
  topicChanged: boolean;
  today: string;
  params?: {
    studentName?: string | null; teacherName?: string | null; className?: string | null; section?: string | null;
  };
  /** A uniquely-matched student from the fetched data (full name beats the typed first name). */
  matchedStudent?: StudentRef | null;
  dateRange?: DateRange | null;
  pendingAction?: { actionId: string } | null;
}

export function updateState(prev: ConversationState, t: TurnOutcome): ConversationState {
  const base = t.topicChanged ? emptyState() : prev;
  const module = moduleForIntent(t.intentId) ?? detectModule(t.message) ?? base.module;
  const studentName = t.params?.studentName?.trim();
  const teacherName = t.params?.teacherName?.trim();
  // An explicitly named class or teacher in this turn replaces a remembered student.
  const student: StudentRef | null = t.matchedStudent
    ?? (studentName
      ? { name: studentName, className: t.params?.className ?? undefined, section: t.params?.section ?? undefined }
      : t.params?.className || teacherName ? null : base.student);
  // A named student replaces any remembered class/teacher focus, and vice versa.
  const className = student && studentName ? null : t.params?.className ?? base.className;
  return {
    intentId: t.intentId ?? base.intentId,
    module,
    topic: t.intentId ?? base.topic,
    lastUserQuery: t.message.slice(0, 300),
    lastAssistantReply: t.reply.slice(0, 400),
    student,
    teacher: teacherName ? { name: teacherName } : student ? null : base.teacher,
    className,
    section: className ? (t.params?.section ?? base.section) : null,
    dateRange: t.dateRange ?? parseDateRange(t.message, t.today) ?? base.dateRange,
    lastDataset: t.intentId ? { intentId: t.intentId, label: t.intentId.toLowerCase().replace(/_/g, ' ') } : base.lastDataset,
    pendingAction: t.pendingAction ?? null,
    updatedAt: new Date().toISOString(),
  };
}

/** Compact text for the LLM fallback rewrite. Contains no records — only the entity labels. */
export function describeState(s: ConversationState): string {
  const parts: string[] = [];
  if (s.module) parts.push(`module: ${s.module}`);
  if (s.student) parts.push(`student: ${s.student.name}${s.student.className ? ` class ${s.student.className}${s.student.section ?? ''}` : ''}`);
  if (s.teacher) parts.push(`teacher: ${s.teacher.name}`);
  if (s.className) parts.push(`class: ${s.className}${s.section ?? ''}`);
  if (s.dateRange) parts.push(`period: ${s.dateRange.label} (${s.dateRange.from} to ${s.dateRange.to})`);
  if (s.lastUserQuery) parts.push(`previous question: ${s.lastUserQuery}`);
  return parts.join('; ');
}

/** State older than this is treated as a fresh conversation. */
export const STATE_TTL_MS = 2 * 60 * 60 * 1000;

export function isFresh(s: ConversationState, now = Date.now()): boolean {
  return now - new Date(s.updatedAt).getTime() < STATE_TTL_MS;
}
