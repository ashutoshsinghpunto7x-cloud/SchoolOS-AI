import { normalize, NormalizedText } from './normalize';
import { detectConcepts, Concept } from './concepts';
import { readSlots, Slots } from './slots';

// ── Tier 0: zero-token router ─────────────────────────────────────────────────
// Scores every intent, screen and action from concepts + slots. When one option
// clearly wins it is the answer, at no model cost. When two are close, or none
// fits, it returns the short list of candidates so Tier 1 (one small model call)
// only has to choose between a handful instead of ~120 options.

export type LocalKind = 'navigate' | 'action' | 'intent' | 'unsupported';

export interface LocalCandidate {
  kind: Exclude<LocalKind, 'unsupported'>;
  id: string;
  score: number;
}

export type UnsupportedReason = 'greeting' | 'thanks' | 'destructive' | 'identity' | 'out_of_scope' | 'general';

export interface LocalRoute {
  /** Set when the router is confident; null means "ask Tier 1". */
  decision: { kind: LocalKind; id: string | null } | null;
  /** Why the message is unsupported (decision.kind === 'unsupported'), so a canned reply can be chosen. */
  unsupportedReason?: UnsupportedReason;
  /** Best candidates, highest first (at most 6). */
  candidates: LocalCandidate[];
  slots: Slots;
  concepts: Set<Concept>;
  normalized: NormalizedText;
}

interface Ctx {
  c: Set<Concept>;
  t: string;
  s: Slots;
  /** A name-like word run is present. */
  name: boolean;
  /** A name sits next to a teacher title ("Rahul sir", "Mrs Gupta"). */
  tName: boolean;
  cls: boolean;
  q: boolean;
  imp: boolean;
}

const has = (x: Ctx, ...cs: Concept[]) => cs.some((k) => x.c.has(k));
const all = (x: Ctx, ...cs: Concept[]) => cs.every((k) => x.c.has(k));

/** Topics a question can be about. An intent rejects a message that is mostly about another one. */
const DOMAINS: Concept[] = [
  'FEE', 'ENQUIRY', 'VISITOR', 'EXAM', 'MARKS', 'RESULT', 'FAIL', 'HOMEWORK', 'EXPENSE', 'SALARY', 'ADMISSION', 'EVENT',
  'BIRTHDAY', 'TRANSPORT', 'STOCK', 'MAINTENANCE', 'PURCHASE', 'INTERVIEW', 'HIRING', 'FOLLOWUP', 'DOCUMENT', 'FORM',
  'BEHAVIOR', 'LOGS', 'CREDITS', 'SYLLABUS', 'SUBSTITUTE', 'TIMETABLE', 'LATE', 'MOCKTEST', 'CANDIDATE', 'BRIEFING', 'ALERT',
];
const foreign = (x: Ctx, ...allowed: Concept[]) => DOMAINS.some((d) => x.c.has(d) && !allowed.includes(d));

/** Main questions per topic, offered to Tier 1 when the topic is clear but no rule fits. */
const TOPIC_FALLBACK: [Concept, string[]][] = [
  ['FEE', ['FEE_SUMMARY', 'FEE_DEFAULTERS', 'LOWEST_FEE_COLLECTION_CLASS', 'FEE_COLLECTION_PERIOD', 'FEE_TREND']],
  ['ATTEND', ['ATTENDANCE_SUMMARY', 'CLASS_ATTENDANCE_PERIOD', 'LOW_ATTENDANCE_STUDENTS', 'ATTENDANCE_TREND']],
  ['MARKS', ['RESULTS_ANALYSIS', 'TOP_BOTTOM_STUDENTS', 'FAILED_STUDENTS']],
  ['RESULT', ['RESULTS_ANALYSIS', 'TOP_BOTTOM_STUDENTS', 'FAILED_STUDENTS']],
  ['EXAM', ['UPCOMING_EXAMS', 'RESULTS_ANALYSIS', 'EXAMS_MISSING_MARKS']],
  ['ENQUIRY', ['ADMISSION_STATUS', 'TODAYS_ENQUIRIES', 'PENDING_FOLLOWUPS']],
  ['ADMISSION', ['ADMISSION_STATUS', 'PENDING_ADMISSION_FORMS', 'TODAYS_ENQUIRIES']],
  ['SALARY', ['PAYROLL_SUMMARY']],
  ['EXPENSE', ['EXPENSE_SUMMARY', 'PENDING_PURCHASES_EXPENSES']],
  ['TEACHER', ['TEACHER_ATTENDANCE', 'ABSENT_TEACHERS_LIST', 'TEACHERS_ON_LEAVE', 'TEACHER_PROFILE']],
];

type Rule = { kind: LocalCandidate['kind']; id: string; score: (x: Ctx) => number };
const I = (id: string, score: Rule['score']): Rule => ({ kind: 'intent', id, score });
const A = (id: string, score: Rule['score']): Rule => ({ kind: 'action', id, score });
const when = (cond: boolean, s: number) => (cond ? s : 0);

// ── Data questions ──────────────────────────────────────────────────────────
const INTENT_RULES: Rule[] = [
  // Attendance — today, whole school
  I('STUDENT_PRESENT_COUNT', (x) => when(has(x, 'COUNT') && (has(x, 'PRESENT') || has(x, 'CAME')) && !has(x, 'TEACHER', 'STAFF', 'ABSENT', 'LATE', 'RANGE', 'TREND', 'PERCENT')
    && !x.name && !x.cls && !foreign(x), 3)),
  I('STUDENT_ABSENT_COUNT', (x) => when(all(x, 'COUNT', 'ABSENT') && !has(x, 'TEACHER', 'STAFF', 'LIST', 'WHO', 'RANGE') && !x.name && !x.cls && !foreign(x), 3)),
  I('ATTENDANCE_PERCENTAGE', (x) => when(has(x, 'PERCENT') && has(x, 'ATTEND', 'PRESENT', 'CAME') && !has(x, 'FEE') && !has(x, 'TEACHER', 'STAFF', 'RANGE', 'TREND', 'LOW', 'HIGH')
    && !x.cls && !x.name && x.s.threshold === null && !foreign(x), 3)),
  I('ATTENDANCE_SUMMARY', (x) => when(has(x, 'ATTEND') && !has(x, 'TEACHER', 'STAFF', 'RANGE', 'TREND', 'LOW', 'HIGH', 'ABSENT', 'LATE', 'PERCENT', 'LEAVE')
    && !x.cls && !x.name && !foreign(x), 2)),
  I('TEACHER_ATTENDANCE', (x) => when(has(x, 'TEACHER') && has(x, 'ATTEND', 'PRESENT', 'CAME') && !has(x, 'ABSENT', 'LATE', 'ON_LEAVE', 'STUDENT', 'RANGE', 'LIST')
    && !x.name && !foreign(x), 3)),
  I('TEACHER_ABSENT_COUNT', (x) => when(all(x, 'TEACHER', 'ABSENT', 'COUNT') && !has(x, 'WHO', 'LIST', 'STUDENT') && !x.name && !foreign(x), 4)),
  I('ABSENT_TEACHERS_LIST', (x) => when(all(x, 'TEACHER', 'ABSENT') && (has(x, 'WHO', 'LIST') || !has(x, 'COUNT')) && !has(x, 'STUDENT', 'RANGE')
    && !x.name && !foreign(x), 3.5)),
  I('ABSENT_STUDENTS_LIST', (x) => when(has(x, 'ABSENT') && (has(x, 'WHO', 'LIST') || x.cls) && !has(x, 'TEACHER', 'STAFF', 'RANGE', 'PARENT')
    && !x.name && !foreign(x), 3.5)),
  I('HIGHEST_ATTENDANCE_CLASS', (x) => when(all(x, 'ATTEND', 'HIGH') && has(x, 'CLASS', 'WHO') && !has(x, 'LOW', 'STUDENT', 'TEACHER') && !foreign(x), 4)),
  I('LOWEST_ATTENDANCE_CLASS', (x) => when(all(x, 'ATTEND', 'LOW') && has(x, 'CLASS', 'WHO') && !has(x, 'STUDENT', 'TEACHER', 'LIST') && x.s.threshold === null
    && !x.cls && !foreign(x), 4)),
  I('LOW_ATTENDANCE_STUDENTS', (x) => when(has(x, 'ATTEND') && (has(x, 'LOW') || x.s.threshold !== null) && (has(x, 'STUDENT', 'LIST') || x.s.threshold !== null)
    && !has(x, 'TEACHER', 'HIGH') && !x.name && !foreign(x), 4)),
  I('CLASS_ATTENDANCE_PERIOD', (x) => when(has(x, 'ATTEND') && (x.cls || has(x, 'RANGE')) && !has(x, 'ABSENT', 'TREND', 'LOW', 'HIGH', 'TEACHER', 'STAFF')
    && !x.name && !foreign(x), 3.5)),
  I('ATTENDANCE_TREND', (x) => when(all(x, 'ATTEND', 'TREND') && !x.name && !foreign(x), 4)),
  I('ALL_STAFF_ATTENDANCE', (x) => when(has(x, 'STAFF') && has(x, 'ATTEND', 'PRESENT', 'ABSENT', 'CAME') && !has(x, 'LATE', 'STUDENT', 'TRANSPORT')
    && !x.name && !foreign(x), 3.5)),
  I('LATE_STAFF', (x) => when(has(x, 'LATE') && has(x, 'TEACHER', 'STAFF', 'WHO', 'CAME') && !has(x, 'FEE', 'STUDENT') && !x.name, 4)),

  // Fees — whole school
  I('FEE_SUMMARY', (x) => when(all(x, 'FEE', 'SUMMARY') && !has(x, 'DEFAULTER', 'TREND', 'HIGH', 'LOW') && !x.cls && !x.name && !foreign(x, 'FEE'), 3)),
  I('TOTAL_FEES_COLLECTED', (x) => when(has(x, 'FEE') && collected(x) && !has(x, 'TODAY', 'TREND', 'HIGH', 'LOW', 'PERCENT', 'PENDING', 'CLASS')
    && !/\b(month|week|yesterday)\b/.test(x.t) && !x.cls && !x.name && !foreign(x, 'FEE'), 3)),
  I('FEE_COLLECTION_PERIOD', (x) => when((has(x, 'FEE') || (has(x, 'COLLECTED') && !foreign(x))) && (collected(x) || has(x, 'COUNT')) && (has(x, 'TODAY') || /\b(month|week)\b/.test(x.t))
    && !has(x, 'TREND', 'PENDING', 'HIGH', 'LOW', 'DEFAULTER', 'CLASS') && !/\b(kal|yesterday)\b/.test(x.t) && !x.cls && !x.name && !foreign(x, 'FEE'), 3.5)),
  I('TOTAL_FEES_OUTSTANDING', (x) => when(all(x, 'FEE', 'PENDING') && !has(x, 'WHO', 'LIST', 'DEFAULTER', 'OVERDUE', 'HIGH', 'LOW', 'STUDENT', 'CLASS')
    && !x.cls && !x.name && !foreign(x, 'FEE'), 3)),
  I('FEE_COLLECTION_PERCENTAGE', (x) => when(all(x, 'FEE', 'PERCENT') && !has(x, 'HIGH', 'LOW', 'CLASS') && !x.cls && !x.name && !foreign(x, 'FEE'), 4)),
  I('OVERDUE_FEES_COUNT', (x) => when(all(x, 'OVERDUE', 'COUNT') && !has(x, 'WHO', 'LIST') && !x.cls && !x.name && !foreign(x, 'FEE'), 4)),
  // "fees of class 7B": what that class still owes. The whole-school totals would answer another question.
  I('FEE_DEFAULTERS', (x) => when((has(x, 'DEFAULTER') || (has(x, 'FEE') && x.cls && !collected(x) && !has(x, 'SUMMARY', 'PERCENT', 'TREND', 'OVERDUE', 'HIGH', 'LOW', 'SEND', 'REMIND')) || (all(x, 'FEE', 'PENDING') && (has(x, 'WHO', 'LIST', 'STUDENT') || x.cls))
    || (has(x, 'OVERDUE') && has(x, 'LIST', 'WHO', 'CLASS'))) && !has(x, 'LOW') && !(has(x, 'HIGH') && !has(x, 'DEFAULTER'))
    && !x.name && !foreign(x, 'FEE'), 4)),
  I('HIGHEST_FEE_COLLECTION_CLASS', (x) => when(has(x, 'FEE') && collected(x) && has(x, 'HIGH') && has(x, 'CLASS', 'WHO') && !has(x, 'LOW', 'PENDING') && !foreign(x, 'FEE'), 4.5)),
  I('LOWEST_FEE_COLLECTION_CLASS', (x) => when(has(x, 'FEE') && has(x, 'CLASS', 'WHO')
    && ((has(x, 'LOW') && collected(x)) || (has(x, 'HIGH') && has(x, 'PENDING'))) && !x.cls && !foreign(x, 'FEE'), 4.5)
    // "why is fee collection lowest in class 10b" asks about the lowest class by name.
    || when(has(x, 'FEE', 'COLLECTED') && has(x, 'LOW') && collected(x) && !!x.cls && !has(x, 'PENDING', 'DEFAULTER') && !x.name && !foreign(x, 'FEE'), 3.5)),
  I('FEE_TREND', (x) => when(has(x, 'FEE') && (has(x, 'TREND') || /\b(kal|yesterday)\b/.test(x.t)) && !has(x, 'PENDING', 'DEFAULTER') && !x.name && !foreign(x, 'FEE'), 4.5)),

  // Admissions & front office
  I('TODAYS_ENQUIRIES', (x) => when((has(x, 'ENQUIRY') && (has(x, 'TODAY', 'COUNT', 'RANGE') || /\bnew\b/.test(x.t)) && !has(x, 'FOLLOWUP', 'DOCUMENT'))
    || (has(x, 'ADMISSION') && /\bnew\b/.test(x.t) && has(x, 'COUNT') && !has(x, 'FORM')), 3.5)),
  I('PENDING_FOLLOWUPS', (x) => when(has(x, 'FOLLOWUP') && !x.name, 3.5)),
  I('DOCUMENTS_PENDING', (x) => when(has(x, 'DOCUMENT') && has(x, 'PENDING', 'ADMISSION', 'MISSING', 'WHO') && !has(x, 'TASK'), 4)),
  I('ADMISSION_STATUS', (x) => when(has(x, 'ADMISSION') && (has(x, 'SUMMARY') || /\b(pipeline|funnel|doing)\b/.test(x.t)) && !has(x, 'FORM', 'DOCUMENT') && !x.name, 3)),
  I('PENDING_ADMISSION_FORMS', (x) => when(all(x, 'ADMISSION', 'FORM') && !x.name, 4)),
  I('VISITORS_TODAY', (x) => when(has(x, 'VISITOR') && !has(x, 'PAGE'), 4)),

  // Whole-school overviews
  I('DAILY_BRIEFING', (x) => when(has(x, 'BRIEFING'), 5) || when(/\bkya\s+kya\s+hai\b/.test(x.t) && /\bschool\b/.test(x.t) && !has(x, 'ALERT'), 3)),
  I('ATTENTION_ALERTS', (x) => when(has(x, 'ALERT') && !has(x, 'MESSAGE', 'NOTICE') && !x.name, 4)),

  // One person
  I('STUDENT_LOOKUP', (x) => when(!!x.s.admissionNo || (!!x.s.rollNumber && x.cls), 6)
    || when(x.name && !x.tName && has(x, 'PROFILE', 'ATTEND', 'FEE', 'MARKS', 'RESULT', 'PRESENT', 'ABSENT', 'STUDENT', 'PARENT')
      && !has(x, 'TEACHER', 'TIMETABLE', 'FREE', 'BEHAVIOR', 'CANDIDATE', 'INTERVIEW', 'HIRING') && !/\blist\b|\b(?:kaun|which)\b/.test(x.t), 5)
    || when(x.name && !x.tName && has(x, 'ADMISSION') && !has(x, 'FORM', 'TEACHER'), 4.5)
    // "how is Riya doing"
    || when(x.name && !x.tName && /\bhow\b.*\b(?:doing|studying)\b|\bpadh (?:rahi|raha)\b/.test(x.t) && !has(x, 'TEACHER', 'STAFF'), 4)
    // "show me Aarav Khan", "who is Riya Gupta", or just the name.
    || when(x.name && !x.tName && (has(x, 'SHOW', 'WHO') || (x.t.split(' ').length <= 3 && !x.cls)) && !foreign(x)
      && !has(x, 'TEACHER', 'STAFF', 'MESSAGE', 'SEND', 'CALL', 'LEAVE', 'APPROVE', 'REJECT', 'MARK', 'ASSIGN', 'TASK', 'CANDIDATE'), 4)),
  I('TEACHER_PROFILE', (x) => when((x.tName || (x.name && has(x, 'TEACHER'))) && has(x, 'PROFILE', 'ATTEND', 'PRESENT', 'ABSENT', 'SUMMARY', 'RESULT')
    && !has(x, 'TIMETABLE', 'FREE', 'PERIOD', 'LEAVE'), 5)),
  I('TEACHER_SCHEDULE', (x) => when((x.tName || (x.name && has(x, 'TEACHER'))) && has(x, 'TIMETABLE', 'FREE', 'PERIOD'), 5.5)),
  I('BEHAVIOR_SUMMARY', (x) => when(has(x, 'BEHAVIOR') && !has(x, 'MAINTENANCE'), 4)),

  // Students & results
  I('CLASS_STRENGTH_ROSTER', (x) => when(has(x, 'STRENGTH') && !has(x, 'ATTEND', 'FEE'), 4.5)
    || when(has(x, 'STUDENT') && has(x, 'COUNT') && (x.cls || has(x, 'ALL', 'CLASS') || /\b(school|har)\b/.test(x.t))
      && !has(x, 'ATTEND', 'PRESENT', 'ABSENT', 'CAME', 'FAIL', 'TODAY', 'LATE') && !x.name && !foreign(x), 4)
    || when(has(x, 'LIST') && x.cls && !has(x, 'ABSENT', 'FEE', 'PENDING', 'ATTEND', 'FAIL', 'HIGH', 'LOW') && !x.name && !foreign(x), 3.5)),
  I('TOP_BOTTOM_STUDENTS', (x) => {
    if (x.name || has(x, 'FAIL', 'ATTEND', 'FEE', 'SUBSTITUTE', 'ANALYSIS') || /\b(?:which|kis|kaun\s+sa)\s+subjects?\b/.test(x.t)) return 0;
    if (/\btoppers?\b|\bscorers?\b/.test(x.t)) return 4.5;
    // "which class did best" is a results question, not a list of students.
    return when(has(x, 'HIGH', 'LOW') && (has(x, 'MARKS', 'RESULT', 'STUDENT') || !!x.s.subject || !!x.s.exam) && !(has(x, 'CLASS') && !x.cls), 4);
  }),
  I('FAILED_STUDENTS', (x) => when(has(x, 'FAIL') && !has(x, 'ANALYSIS') && !x.name, 4.5)),
  I('RESULTS_ANALYSIS', (x) => when((has(x, 'ANALYSIS') || (has(x, 'RESULT') && (!has(x, 'FAIL', 'HIGH', 'LOW') || /\bsubjects?\b/.test(x.t)))) && !x.name && !foreign(x, 'RESULT', 'EXAM', 'MARKS', 'MOCKTEST', 'FAIL'), 3.5)),

  // Staff
  I('TEACHERS_ON_LEAVE', (x) => when((has(x, 'ON_LEAVE') || (has(x, 'LEAVE') && has(x, 'WHO', 'LIST'))) && !has(x, 'REQUEST', 'PENDING', 'STUDENT', 'ABSENT')
    && !x.name && !foreign(x), 4)),
  I('PENDING_LEAVE_REQUESTS', (x) => when(has(x, 'LEAVE') && (has(x, 'REQUEST', 'PENDING') || /\bapprove\s+karn/.test(x.t)) && !x.name && !foreign(x), 4.5)),
  I('FREE_TEACHERS_IN_PERIOD', (x) => when(has(x, 'FREE') && (has(x, 'PERIOD') || x.s.period !== null) && !x.name, 5)),
  I('SUBSTITUTIONS_TODAY', (x) => when(has(x, 'SUBSTITUTE') && !has(x, 'ASSIGN', 'MESSAGE', 'HIGH', 'COUNT') && !/\bleaderboard|ranking\b/.test(x.t) && !x.tName, 4.5)),
  I('SUBSTITUTE_LEADERBOARD', (x) => when(has(x, 'SUBSTITUTE') && (has(x, 'HIGH', 'COUNT') || /\bleaderboard|ranking\b/.test(x.t)) && x.s.period === null && !x.cls && !x.name, 4)),

  // Academics
  I('SYLLABUS_PROGRESS', (x) => when(has(x, 'SYLLABUS') && !has(x, 'TICK') && !has(x, 'PAGE', 'OPEN'), 4)),
  I('PLAN_COMPLIANCE', (x) => when(has(x, 'TICK') || (has(x, 'PLAN') && has(x, 'BEHIND')), 4.5)),
  I('UPCOMING_EXAMS', (x) => when(has(x, 'EXAM') && (has(x, 'UPCOMING', 'TIMETABLE') || /\b(datesheet|date\s+sheet|kab)\b/.test(x.t))
    && !has(x, 'MISSING', 'MARKS', 'RESULT', 'FAIL', 'PENDING', 'REQUEST', 'ANALYSIS', 'HIGH', 'LOW'), 4)),
  I('EXAMS_MISSING_MARKS', (x) => when((has(x, 'MARKS') && has(x, 'MISSING') || (has(x, 'EXAM') && has(x, 'MISSING'))) && !x.name, 4.5)),
  I('PENDING_TEST_APPROVALS', (x) => when((has(x, 'MOCKTEST') || /\btests?\b/.test(x.t)) && (has(x, 'PENDING', 'REQUEST') || /\bapprove\s+karn/.test(x.t)) && !x.name, 4.5)),
  I('HOMEWORK_STATUS', (x) => when(has(x, 'HOMEWORK'), 4)),

  // Operations
  I('INTERVIEWS_SCHEDULED', (x) => when(has(x, 'INTERVIEW'), 4)),
  I('HIRING_POSITIONS', (x) => when(has(x, 'HIRING') && !has(x, 'INTERVIEW', 'CANDIDATE', 'PAGE'), 3.5)),
  I('BIRTHDAYS_TODAY', (x) => when(has(x, 'BIRTHDAY'), 4)),
  I('TRANSPORT_SUMMARY', (x) => when(has(x, 'TRANSPORT') && !has(x, 'ATTEND', 'PAGE'), 3.5)),
  I('PAYROLL_SUMMARY', (x) => when(has(x, 'SALARY'), 4)),
  I('EXPENSE_SUMMARY', (x) => when(has(x, 'EXPENSE') && !has(x, 'PENDING', 'REQUEST', 'PURCHASE', 'APPROVE'), 3.5)),
  I('PENDING_PURCHASES_EXPENSES', (x) => when(has(x, 'PURCHASE', 'EXPENSE') && has(x, 'PENDING', 'REQUEST'), 4.5)),
  I('STOCK_AND_ASSETS', (x) => when(has(x, 'STOCK'), 4)),
  I('OPEN_MAINTENANCE', (x) => when(has(x, 'MAINTENANCE') && !has(x, 'STOCK'), 4)),
  I('UPCOMING_EVENTS', (x) => when(has(x, 'EVENT', 'HOLIDAY') && (has(x, 'UPCOMING', 'WHO', 'QUESTION') || /\b(any|koi)\b/.test(x.t)) && !has(x, 'EXAM'), 3.5)),
  I('ACCOUNT_LOGS', (x) => when(has(x, 'LOGS'), 4)),
  I('WHATSAPP_CALLING_STATUS', (x) => when(has(x, 'CREDITS') || (has(x, 'WHATSAPP') && has(x, 'COUNT', 'SUMMARY')), 4)),
];

function collected(x: Ctx): boolean {
  return has(x, 'COLLECTED') || (has(x, 'FEE') && has(x, 'CAME'));
}

// ── Actions (always previewed and approved before anything changes) ────────
const HALF_DAY = /\bhalf[\s-]?days?\b|\baadhe\s+din\b/;
/** "kaam zyada hai" is a reason, not a job to hand out. */
const BUSY = /\bkaam\s+(?:bahut|bohot|itna|kaafi|kafi)?\s*(?:zyada|jyada|hai|h)\b|\b(?:zyada|jyada|bahut|bohot)\s+kaam\b/;
const ACTION_RULES: Rule[] = [
  A('REVIEW_STUDENT_CHANGE_REQUEST', (x) => when(has(x, 'CHANGE_REQUEST') && has(x, 'APPROVE', 'REJECT'), 6)),
  A('REVIEW_PURCHASE_REQUEST', (x) => when(has(x, 'PURCHASE') && has(x, 'APPROVE', 'REJECT'), 5.5)),
  A('REVIEW_EXPENSE', (x) => when(has(x, 'EXPENSE') && has(x, 'APPROVE') && !has(x, 'PURCHASE'), 5.5)),
  A('REVIEW_MOCK_TEST', (x) => when((has(x, 'MOCKTEST') || /\btests?\b/.test(x.t)) && has(x, 'APPROVE', 'REJECT') && !has(x, 'CHANGE_REQUEST', 'LEAVE'), 5)),
  A('REVIEW_CANDIDATE', (x) => when(has(x, 'CANDIDATE') && (has(x, 'APPROVE', 'REJECT') || /\b(select|shortlist|hold)\b/.test(x.t)), 5.5)
    || when(/^\s*(?:please\s+)?(?:select|shortlist|hire)\b/.test(x.t) && x.name, 5)),
  A('REVIEW_LEAVE_REQUEST', (x) => when(has(x, 'LEAVE') && has(x, 'APPROVE', 'REJECT') && !has(x, 'STUDENT', 'EXCUSED'),
    has(x, 'REJECT') || x.tName || /\bapprove\b|\bmanzoor\b/.test(x.t) ? 5.5 : 4.5)
    // "Priya ne half day maanga hai, mana kar do": a half day is leave too.
    || when(HALF_DAY.test(x.t) && has(x, 'APPROVE', 'REJECT') && !has(x, 'STUDENT', 'EXCUSED', 'MARK'), 6)
    || when(has(x, 'LEAVE') && x.tName && /\b(?:de\s+do|dedo)\b/.test(x.t), 5.5)
    // "Anjali ki leave cancel karo": a named person's request is being refused.
    || when(all(x, 'LEAVE', 'CANCEL') && x.name && !has(x, 'STUDENT', 'HOLIDAY'), 5)),
  A('MARK_STUDENT_EXCUSED', (x) => when(has(x, 'MARK') && has(x, 'EXCUSED') && !x.tName, 5.5)
    || when(has(x, 'LEAVE') && /\b(?:de\s+do|dedo|do\s+do)\b/.test(x.t) && !x.tName && !has(x, 'REJECT'), has(x, 'STUDENT') ? 5.5 : 4.5)),
  A('MARK_TEACHER_ABSENT', (x) => when(all(x, 'MARK', 'ABSENT') && !has(x, 'STUDENT', 'ALL', 'PARENT'), 5)),
  A('REMIND_UNMARKED_ATTENDANCE', (x) => when(has(x, 'REMIND') && has(x, 'ATTEND', 'MARK') && !has(x, 'FEE', 'DEFAULTER', 'PARENT', 'STUDENT'), 5.5)),
  A('SEND_FEE_REMINDER', (x) => when((has(x, 'REMIND') && has(x, 'FEE', 'DEFAULTER', 'PENDING')) || (has(x, 'SEND') && has(x, 'FEE') && has(x, 'DEFAULTER', 'PENDING')), 5.5)),
  A('SEND_WHATSAPP_BROADCAST', (x) => when(has(x, 'WHATSAPP') && (has(x, 'SEND', 'PARENT', 'ALL') || /^\s*whatsapp\b/.test(x.t)) && !has(x, 'CREDITS'), 5)),
  A('CALL_PARENTS_BROADCAST', (x) => when(has(x, 'CALL') && (has(x, 'PARENT', 'ALL') || /\beveryone\b/.test(x.t)) && !has(x, 'FOLLOWUP', 'ENQUIRY'), 5)),
  A('SEND_NOTICE', (x) => when((has(x, 'NOTICE') && (has(x, 'SEND') || /\b(post|daal|daalo|bhej|bhejo)\b/.test(x.t)))
    || (has(x, 'PARENT') && has(x, 'SEND', 'MESSAGE') && !has(x, 'WHATSAPP', 'CALL', 'REMIND')), 4.5)
    // "send message to all teachers saying …" is a notice; a private message is for one person or desk.
    || when(all(x, 'ALL', 'TEACHER') && has(x, 'SEND', 'MESSAGE') && !x.name && !has(x, 'WHATSAPP', 'CALL', 'REMIND', 'TASK', 'MEETING'), 5.5)),
  A('ASSIGN_RECEPTION_TASK', (x) => when((has(x, 'TASK') && !BUSY.test(x.t) && (has(x, 'RECEPTION') || x.name)) || (has(x, 'SEND') && has(x, 'ENQUIRY', 'FOLLOWUP') && !has(x, 'PARENT')), 5.5)),
  A('SEND_STAFF_MESSAGE', (x) => when(has(x, 'MESSAGE', 'SEND') && (x.tName || has(x, 'TEACHER', 'STAFF', 'RECEPTION') || (x.name && has(x, 'MESSAGE')))
    && !has(x, 'PARENT', 'NOTICE', 'REMIND', 'TASK', 'WHATSAPP', 'CALL'), 4.5)),
  A('SCHEDULE_STAFF_MEETING', (x) => when(has(x, 'MEETING') && (has(x, 'CREATE') || /\b(call|arrange|bulao|rakho|keep)\b/.test(x.t) || (has(x, 'STAFF', 'TEACHER') && !!x.s.date && /\d\s?(?:am|pm|baje)\b/.test(x.t))) && !has(x, 'PARENT', 'MESSAGE', 'NOTICE', 'SEND'), 5)),
  A('EDIT_EVENT', (x) => when(has(x, 'EVENT', 'HOLIDAY') && has(x, 'EDIT', 'CANCEL') && !has(x, 'PERIOD'), 5.5)),
  A('CREATE_EVENT', (x) => when((has(x, 'EVENT', 'HOLIDAY') || (has(x, 'LEAVE') && /\bcalendar\b/.test(x.t))) && (has(x, 'CREATE') || /\b(daal|daalo)\b/.test(x.t))
    && !has(x, 'EDIT', 'CANCEL', 'NOTICE', 'MESSAGE', 'SEND', 'MEETING'), 5)),
  A('MOVE_TIMETABLE_PERIOD', (x) => when(has(x, 'EDIT') && (has(x, 'PERIOD') || x.s.period !== null) && !has(x, 'EVENT'), 5.5)),
  A('ASSIGN_SUBSTITUTE', (x) => when(has(x, 'SUBSTITUTE') && has(x, 'ASSIGN'), 5.5)
    || when(has(x, 'ASSIGN') && x.name && x.cls && x.s.period !== null && !x.s.subject, 5)),
  A('SET_TIMETABLE_PERIOD', (x) => when(has(x, 'ASSIGN') && has(x, 'PERIOD') && !!x.s.subject && !has(x, 'SUBSTITUTE', 'EDIT'), 5)
    // "clear period 4 of 8A"
    || when(/\b(?:clear|empty|khali)\b/.test(x.t) && x.cls && (x.s.period !== null || has(x, 'PERIOD')) && !has(x, 'WHO', 'TEACHER', 'FEE'), 6)),
];

// ── Screens ─────────────────────────────────────────────────────────────────
// Most specific phrase first: "report card templates" before "report cards", "planner" before "teachers".
const NAV_TARGETS: Array<[string, RegExp]> = [
  ['NAV_FRONT_OFFICE_REPORTS', /\bfront\s+office\s+reports?\b/],
  ['NAV_REPORT_CARD_TEMPLATES', /\breport\s+card\s+templates?\b/],
  ['NAV_TERM_REPORT_CARDS', /\bterm\s+report\s+cards?\b/],
  ['NAV_STUDENT_EDIT_REQUESTS', /\b(?:student\s+)?(?:record\s+)?edit\s+requests?\b|\bedit\s+approvals?\b/],
  ['NAV_DISCOUNT_APPROVALS', /\bdiscount(?:\s+approvals?)?\b|\bconcessions?\b/],
  ['NAV_LEAVE_APPROVALS', /\bleave\s+(?:approvals?|requests?)\b|\bstaff\s+leaves?\b|\bleave\s+(?:ke\s+)?requests\b/],
  ['NAV_TEST_APPROVALS', /\b(?:test|paper)\s+approvals?\b/],
  ['NAV_ATTENDANCE_SCANNER', /\b(?:qr\s+)?scanner\b/],
  ['NAV_TEACHERS_TODAY', /\bteachers?\s+(?:today|summary)\b/],
  ['NAV_TEACHER_TIMETABLE', /\bteacher\s+(?:timetables?|builder)\b|\btimetable\s+builder\b/],
  ['NAV_CLASS_TIMETABLE', /\bclass\s+timetables?\b/],
  ['NAV_SCHOOL_TIMETABLE', /\btimetables?\b|\bsamay\s+sarani\b/],
  ['NAV_ACADEMIC_PLAN', /\bacademic\s+plan\b|\bplanner\b|\bsyllabus\b|\blesson\s+plans?\b/],
  ['NAV_CLASS_TEACHERS', /\bclass\s+teachers?\b/],
  ['NAV_NEW_ADMISSION', /\bnew\s+admission\b|\badmission\s+form\b|\badmit\b/],
  ['NAV_ENQUIRIES', /\benquiry\b|\badmission\s+leads?\b/],
  ['NAV_MARKS', /\bmarks\b|\breport\s+cards?\b/],
  ['NAV_QUESTION_BANK', /\bquestion\s+bank\b/],
  ['NAV_EXAMS', /\bexam\b|\bunit\s+tests?\b/],
  ['NAV_SCHOOL_POSTS', /\bschool\s+(?:news|posts)\b|\bnews\s+and\s+activities\b|\bhomework\b/],
  ['NAV_CHANGE_PASSWORD', /\bpassword\b/],
  ['NAV_ATTENDANCE', /\battendance\b/],
  ['NAV_FEES', /\bfees\b|\bdefaulters?\b/],
  ['NAV_CANDIDATES', /\b(?:job\s+)?candidates?\b|\bresumes?\b|\bcvs?\b/],
  ['NAV_RECRUITMENT', /\brecruitment\b|\bhiring\b|\binterviews?\b/],
  ['NAV_VISITORS', /\bvisitors\b|\bgate\s+pass\b/],
  ['NAV_TRANSPORT', /\btransport\b|\bbuses\b|\broutes\b/],
  ['NAV_CALENDAR', /\bcalendar\b|\bholidays?\b/],
  ['NAV_COMMUNICATION', /\bparent\s+(?:messaging|communication)\b|\bcommunication\b|\bannouncements?\b/],
  ['NAV_MESSAGES', /\bmessage\b|\bchat\b|\binbox\b/],
  ['NAV_INSIGHTS', /\binsights?\b|\banalytics\b/],
  ['NAV_SETTINGS', /\bsettings?\b|\bschool\s+profile\b/],
  ['NAV_EMPLOYEES', /\bemployees?\b|\bstaff\b|\bhr\b/],
  ['NAV_STUDENTS', /\bstudents\b|\bstudent\s+directory\b/],
  ['NAV_TEACHERS', /\bteachers\b|\bteacher\s+directory\b/],
  ['NAV_DASHBOARD', /\bdashboard\b|\bhome\b/],
];

/** "open" used as an adjective ("open maintenance", "open positions") is not a request to open a screen. */
const OPEN_ADJECTIVE = /\bopen\s+(?:maintenance|positions?|hiring|tickets?|requests?|complaints?|vacanc\w*|issues?)\b|^\s*open\s+leave\s+requests?\s*$/;

function navTarget(t: string): string | null {
  for (const [id, re] of NAV_TARGETS) if (re.test(t)) return id;
  return null;
}

const DESTRUCTIVE_EXTRA = /\b(?:delete|wipe|erase|remove|drop|hata\s+do)\b.*\b(?:all|every|records?|database|students|teachers|fees|data)\b|\bfail\s+kar\s+do\b/;
const IDENTITY = /\b(?:what\s+(?:can|do)\s+you\s+do|how\s+can\s+you\s+help|kya\s+kar\s+sakte|aap\s+kya\s+kar|aap\s+kaun\s+ho|who\s+are\s+you|what\s+are\s+you|tum\s+kaun\s+ho|mera\s+naam\s+kya|what\s+is\s+my\s+name|your\s+name)\b/;
const OTHERS_PASSWORD = /\bpassword\b/;
const SMALL_TALK = /\b(?:joke|chutkula|weather|mausam|cricket|movie|song|gaana|capital\s+of|president\s+of|prime\s+minister|recipe)\b/;

function topDistinct(scored: LocalCandidate[]): LocalCandidate[] {
  const seen = new Set<string>();
  return scored.filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true))).slice(0, 6);
}

export function routeLocally(message: string, today: string): LocalRoute {
  const n = normalize(message);
  const c = detectConcepts(n.text);
  const s = readSlots(n, today);
  const base = { slots: s, concepts: c, normalized: n };

  // ── Things that never need a lookup or a model ──
  if (!n.text) return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'out_of_scope', candidates: [] };
  if (c.has('GREETING')) return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'greeting', candidates: [] };
  if (c.has('THANKS')) return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'thanks', candidates: [] };
  if (c.has('DESTRUCTIVE') || DESTRUCTIVE_EXTRA.test(n.text)) {
    return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'destructive', candidates: [] };
  }
  if (IDENTITY.test(n.text)) return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'identity', candidates: [] };
  // Changing SOMEONE ELSE's password is never offered; one's own is the Change Password screen.
  if (OTHERS_PASSWORD.test(n.text)) {
    if (/\b(?:my|mera|meri|apna|apni)\b/.test(n.text) || !s.nameCandidates.length) {
      return { ...base, decision: { kind: 'navigate', id: 'NAV_CHANGE_PASSWORD' }, candidates: [{ kind: 'navigate', id: 'NAV_CHANGE_PASSWORD', score: 7 }] };
    }
    return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'destructive', candidates: [] };
  }
  const schoolTopic = DOMAINS.some((d) => c.has(d)) || ['ATTEND', 'STUDENT', 'TEACHER', 'PARENT', 'STAFF', 'SEND', 'CALL', 'NOTICE', 'MESSAGE'].some((k) => c.has(k as Concept));
  if (SMALL_TALK.test(n.text) && !schoolTopic) return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'out_of_scope', candidates: [] };

  const strongImperative = /^(?:please\s+|pls\s+|kindly\s+)?(?:(?:don'?t|do\s+not|never)\s+)?(?:clear|empty|staff\s+meeting|teachers?\s+meeting|send|notify|broadcast|remind|approve|reject|decline|mark|assign|appoint|create|add|schedule|set\s+up|cancel|move|reschedule|call|whatsapp|message|text|post|select|shortlist|tell(?!\s+me\b)|ask(?!\s+me\b))\b/.test(n.text);
  // "whatsapp credits left" is a question about the account, not a broadcast.
  const asksForBalance = c.has('CREDITS');
  const x: Ctx = {
    c, t: n.text, s,
    name: s.nameCandidates.length > 0 || s.unknownDevanagari,
    tName: s.nameCandidates.some((nc) => nc.honorific),
    cls: s.className !== null,
    q: c.has('QUESTION') || c.has('COUNT') || c.has('WHO'),
    imp: (strongImperative && !asksForBalance) || ['SEND', 'REMIND', 'REJECT', 'CANCEL', 'EDIT', 'MARK', 'ASSIGN', 'TASK'].some((k) => c.has(k as Concept))
      || (c.has('WHATSAPP') && !c.has('CREDITS'))
      || (c.has('CALL') && !c.has('FOLLOWUP')) || (c.has('APPROVE') && !c.has('PENDING') && !c.has('COUNT'))
      || (c.has('CREATE') && /\b(?:create|add|rakho|daal\s+do|daalo|schedule\s+a|set\s+up|organi[sz]e)\b/.test(n.text))
      || (/\b(?:daal\s+do|daalo)\b/.test(n.text))
      || ((c.has('EVENT') || c.has('HOLIDAY')) && /\b(?:karo|kar\s+do|rakho)\b/.test(n.text)),
  };

  // ── Screens: an explicit "open / kholo / go to" or "… page" ──
  const wantsScreen = (c.has('OPEN') && !OPEN_ADJECTIVE.test(n.text)) || c.has('PAGE')
    || (/\b(?:dikhao|dekhna|show)\b/.test(n.text) && !c.has('QUESTION') && !c.has('COUNT') && !c.has('WHO'));
  const nav = wantsScreen ? navTarget(n.text) : null;
  const explicitScreen = ((c.has('OPEN') && !OPEN_ADJECTIVE.test(n.text)) || c.has('PAGE')) && !x.imp;

  const scored: LocalCandidate[] = [];
  const pushRules = (rules: Rule[]) => {
    for (const r of rules) {
      const score = r.score(x);
      if (score > 0) scored.push({ kind: r.kind, id: r.id, score });
    }
  };

  // A command never answers a question and a question never fires a command.
  const strictQuestion = c.has('COUNT') || c.has('WHO') || /\?\s*$/.test(n.raw);
  if (!x.imp || x.q) pushRules(INTENT_RULES);
  if (x.imp && !strictQuestion) pushRules(ACTION_RULES);
  if (nav) {
    // An explicit "open … / … page" wins over a data answer; a bare "dikhao X" only when nothing else fits.
    scored.push({ kind: 'navigate', id: nav, score: explicitScreen ? 7 : 1 });
  }
  scored.sort((a, b) => b.score - a.score);
  const candidates = topDistinct(scored);

  if (!candidates.length) {
    // A clear school topic that no rule settled still gets a short, relevant list for Tier 1 —
    // never the whole menu. These never answer on their own (decision stays null).
    const fallback = topDistinct(TOPIC_FALLBACK.filter(([concept]) => c.has(concept)).flatMap(([, ids], i) =>
      ids.map((id, j) => ({ kind: 'intent' as const, id, score: 1 - i * 0.1 - j * 0.01 }))));
    if (fallback.length) return { ...base, decision: null, candidates: fallback };
    const anyDomain = DOMAINS.some((d) => c.has(d)) || c.has('ATTEND') || c.has('STUDENT') || c.has('TEACHER') || x.name;
    if (c.has('DRAFT')) return { ...base, decision: null, unsupportedReason: 'general', candidates };
    if (!anyDomain && n.tokens.length <= 6) {
      return { ...base, decision: { kind: 'unsupported', id: null }, unsupportedReason: 'out_of_scope', candidates };
    }
    return { ...base, decision: null, candidates };
  }

  const [best, second] = candidates;
  const clear = !second || best.score - second.score >= 0.75;
  return { ...base, decision: clear ? { kind: best.kind, id: best.id } : null, candidates };
}
