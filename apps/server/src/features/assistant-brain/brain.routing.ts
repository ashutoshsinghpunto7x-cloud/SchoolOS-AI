import type { BrainTurn } from './brain.memory';

// ── When the instant built-in answers are not enough ─────────────────────────
// The principal assistant has fast hand-written answers for common questions. They
// are right only when the question asks exactly what they show. A question with an
// extra condition ("girls", "more than", "compare", "in November"), or a follow-up to
// something the brain worked out, must go to the brain, or the condition is ignored.

const QUALIFIERS: RegExp[] = [
  /\b(?:girls?|boys?|female|male|ladk(?:i|iyan|iya|iyon|e|on|a))\b|लड़क/i,
  /\b(?:more|less|greater|fewer|higher|lower|zyada|jyada|kam)\s+(?:than|se)\b|\b(?:above|over|under|at\s+least|at\s+most|exceed\w*)\s+(?:rs\.?|₹)?\s*\d/i,
  /\b(?:compare\w*|comparison|versus|vs|difference|tulna|farak)\b|तुलना/i,
  /\b(?:most|least|sabse)\b|सबसे/i,
  /\b(?:why|reasons?|kyon|kyun|kyu)\b|क्यों/i,
  /\b(?:without|except|excluding|other\s+than|but\s+(?:not|have|has|with|still)|as\s+well\s+as|along\s+with|who\s+also|both)\b/i,
  /\b(?:average|avg|ratio|median|month\s*(?:wise|by\s+month)|each\s+month|per\s+(?:month|student|teacher|day)|gender|percent(?:age)?\s+of)\b/i,
  /\b(?:january|february|march|april|june|july|august|september|october|november|december|jan|feb|aug|sept?|oct|nov|dec|quarter|last\s+year|this\s+year|since|between)\b/i,
  /\b(?:cash|upi|cheque|online\s+payments?|receipt|joined|joining|qualification|address|locality|route|father|mother|papa|mummy)\b/i,
];

export const TOPICS: RegExp[] = [
  /\bfees?\b|\bdues?\b|फीस/i, /\battendance\b|\babsent\b|\bpresent\b|उपस्थि|हाज़िर/i, /\bmarks?\b|\bresults?\b|\bscored?\b|\btopp?ers?\b|\bfail(?:ed)?\b|अंक/i,
  /\bbehaviou?r\b|\bdiscipline\b/i, /\bhome\s?work\b/i, /\bbus\b|\btransport\b/i, /\bon\s+leave\b/i,
];

const SCHOOL_WORDS = /\b(?:class(?:es)?|\d{1,2}\s?[a-d]|students?|teach\w*|subjects?|padha\w*|staff|parents?|periods?|timetable|exams?|salar(?:y|ies)|visitors?|admissions?|enquir\w*|receipts?|expenses?|vendors?|holidays?|syllabus|report\s?cards?|bachch\w*)\b|कक्षा|छात्र|शिक्षक|परीक्षा/i;
/** It names something a school keeps records of, so "I only help with school work" would be a wrong answer. */
export const hasSchoolWords = (message: string): boolean => SCHOOL_WORDS.test(message) || TOPICS.some((re) => re.test(message));

/** It sets a condition the ready-made answers would ignore. */
export const hasQualifiers = (message: string): boolean => QUALIFIERS.some((re) => re.test(message));

/** The question asks for more than one ready-made answer covers. */
export const hasExtraConditions = (message: string): boolean =>
  hasQualifiers(message) || TOPICS.filter((re) => re.test(message)).length > 1;

const REFERS_BACK = /\b(?:them|their|they|those|these|his|her|him|she|he|it|its|same|there|unk[aei]|ink[aei]|unhe|unme[in]*|inme[in]*|usk[aei]|isk[aei]|us|wo|woh|vo|ye|yeh)\b|उनक|इनक|उसक|इसक|उन|इन|वही/i;
const STARTS_AS_FOLLOW_UP = /^\s*(?:and|aur|or|also|only|just|sirf|what\s+about|how\s+about|names?|show|list|tell|explain|why|how\s+many|who|which|total|phone|number|in\s+(?:english|hindi)|और|सिर्फ|नाम)\b/i;
const DOUBT = /\b(?:are\s+(?:you|u)\s+sure|sure\s*\?|really|(?:that'?s|this\s+is|its|it'?s|you'?re)\s+(?:wrong|incorrect|not\s+right)|wrong|incorrect|check\s+again|re-?check|galat|sahi\s+(?:hai|se)|pakka)\b|गलत|ग़लत|पक्का/i;

/** Built-in answers that only ever show today (or this month), whatever day was asked for. */
const TODAY_ONLY = new Set([
  'LATE_STAFF', 'ABSENT_TEACHERS_LIST', 'ABSENT_STUDENTS_LIST', 'STUDENT_PRESENT_COUNT', 'STUDENT_ABSENT_COUNT', 'ATTENDANCE_PERCENTAGE', 'TEACHER_ATTENDANCE', 'TEACHER_ABSENT_COUNT',
  'HIGHEST_ATTENDANCE_CLASS', 'LOWEST_ATTENDANCE_CLASS', 'ALL_STAFF_ATTENDANCE', 'VISITORS_TODAY', 'BIRTHDAYS_TODAY', 'HOMEWORK_STATUS', 'PLAN_COMPLIANCE', 'TODAYS_ENQUIRIES', 'FEE_COLLECTION_PERIOD',
]);
const ANOTHER_DAY = /\b(?:yesterday|tomorrow|kal|parso\w*|last|previous|past|pich+l[ei]|pich+h?l[ei]|week|hafte|(?:mon|tues|wednes|thurs|fri|satur)day|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})\b|कल|परसों|पिछल|हफ़्ते|हफ्ते/i;

/** The ready answer would quietly show the wrong day. */
export const wrongDayFor = (intentId: string | null | undefined, message: string): boolean => !!intentId && TODAY_ONLY.has(intentId) && ANOTHER_DAY.test(message);

/** "How do I approve a leave?" wants the steps, not the approval itself. */
export const asksHowTo = (message: string): boolean =>
  /^\s*(?:please\s+)?(?:tell\s+me\s+)?how\s+(?:do|can|to|should|does)\s+(?:i|we|one|you|a|the)?\b|\bkaise\s+(?:\w+\s+)?(?:kar\w*|kiya|ho\w*|bana\w*|dal\w*|dekh\w*|bhej\w*)\b|कैसे\s+(?:कर|बना|डाल|देख|भेज)/i.test(message);

/** "Is he regular?", "can someone cover her period?": a judgement about the last person, not their whole profile. */
const ASKS_ABOUT_THEM = /^\s*(?:is|was|are|were|does|did|do|has|have|can|will|should|how|who|when|kya|क्या)\b/i;

/** Leans on what was said just before. Only the brain remembers how its own last answer was looked up. */
export function continuesBrainTurn(message: string, turns: BrainTurn[]): boolean {
  const last = turns[turns.length - 1];
  if (!last) return false;
  if (DOUBT.test(message) && message.split(/\s+/).length <= 10) return true;
  if (ASKS_ABOUT_THEM.test(message) && /\b(?:he|she|him|her|his|they|them|their|wo|woh|usk[aei]|unk[aei]|isk[aei]|ink[aei])\b/i.test(message)) return true;
  if (last.by !== 'brain') return false;
  const words = message.trim().split(/\s+/).length;
  return words <= 3 || (words <= 10 && (REFERS_BACK.test(message) || STARTS_AS_FOLLOW_UP.test(message)));
}
