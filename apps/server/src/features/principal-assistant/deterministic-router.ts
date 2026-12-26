import { isIntentAllowed } from './intent-access';
import type { RouteDecision } from './unified-router';
import { routeLocally, LocalRoute } from './nlu/local-router';
import { renderTemplate } from './reply-templates';
import { attendanceRepository } from '../attendance/attendance.repository';

const MUTATING_VERBS =
  /\b(assign|appoint|approve|reject|decline|deny|send|message|notify|broadcast|create|add|delete|remove|wipe|mark\s+(?:all|everyone|student|teacher)|update|change\s+(?:plan|topic|chapter|marks)|reschedule|move\s+lesson|bhejo|bhej\s+do|lagao|laga\s+do)\b|लगाओ|नियुक्त|भेजो|मंज़ूर/i;

const NAV_PREFIX = /^\s*(?:please\s+)?(?:open|go\s+to|take\s+me\s+to|navigate\s+to|launch)\s+(.+?)\s*$/i;
const NAV_SUFFIX = /^\s*(.+?)\s+(?:page|screen)?\s*(?:kholo|khol\s+do|open\s+karo)\s*$/i;

const NAV_KEYWORDS: Array<{ id: string; pattern: RegExp }> = [
  // Longer names first, so "front office reports" or "term report cards" are not caught by a shorter word.
  { id: 'NAV_FRONT_OFFICE_REPORTS', pattern: /\bfront\s+office\s+reports?\b/i },
  { id: 'NAV_REPORT_CARD_TEMPLATES', pattern: /\breport\s+card\s+templates?\b/i },
  { id: 'NAV_TERM_REPORT_CARDS', pattern: /\bterm\s+report\s+cards?\b/i },
  { id: 'NAV_MARKS', pattern: /\b(marks|report\s+cards?)\b/i },
  { id: 'NAV_SCHOOL_POSTS', pattern: /\b(school\s+news|news\s+and\s+activities|school\s+posts|homework)\b/i },
  { id: 'NAV_CHANGE_PASSWORD', pattern: /\b(change\s+password|my\s+password|mera\s+password|password\s+badalna)\b|पासवर्ड/i },
  { id: 'NAV_ATTENDANCE_SCANNER', pattern: /\b(qr\s+scanner|attendance\s+scanner)\b/i },
  { id: 'NAV_TEACHERS_TODAY', pattern: /\b(teachers?\s+today|teachers?\s+summary)\b/i },
  { id: 'NAV_ATTENDANCE', pattern: /\b(attendance|upasthiti|hazri)\b|उपस्थित|हाज़िरी/i },
  { id: 'NAV_DISCOUNT_APPROVALS', pattern: /\b(discount\s+approvals?|fee\s+concessions?)\b/i },
  { id: 'NAV_FEES', pattern: /\b(fees?|fee\s+records?|shulk)\b|फीस|शुल्क/i },
  { id: 'NAV_LEAVE_APPROVALS', pattern: /\b(leave\s+approvals?|leave\s+requests?|staff\s+leaves?|chh?utti)\b|छुट्टी/i },
  { id: 'NAV_TEST_APPROVALS', pattern: /\b(test\s+approvals?|paper\s+approvals?)\b/i },
  { id: 'NAV_TEACHER_TIMETABLE', pattern: /\b(teacher\s+timetables?|teacher\s+builder)\b/i },
  { id: 'NAV_CLASS_TIMETABLE', pattern: /\b(class\s+timetables?)\b/i },
  { id: 'NAV_SCHOOL_TIMETABLE', pattern: /\b(timetables?|school\s+timetable|time\s+table|samay\s+sarani)\b|टाइमटेबल|समय\s+सारणी/i },
  { id: 'NAV_ACADEMIC_PLAN', pattern: /\b(academic\s+plan|syllabus|lesson\s+plan\w*)\b|पाठ्यक्रम|सिलेबस/i },
  { id: 'NAV_NEW_ADMISSION', pattern: /\b(new\s+admission|admit\s+student)\b/i },
  { id: 'NAV_ENQUIRIES', pattern: /\b(enquir(?:y|ies)|admission\s+leads?)\b|पूछताछ/i },
  { id: 'NAV_STUDENT_EDIT_REQUESTS', pattern: /\b(student(?:\s+record)?\s+edit\s+requests?|edit\s+approvals?)\b/i },
  { id: 'NAV_STUDENTS', pattern: /\b(students?|student\s+directory|bachche|vidyarthi)\b|छात्र|विद्यार्थी/i },
  { id: 'NAV_CLASS_TEACHERS', pattern: /\b(class\s+teachers?(?:\s+allocation)?)\b/i },
  { id: 'NAV_TEACHERS', pattern: /\b(teachers?|teacher\s+directory|shikshak)\b|शिक्षक|टीचर/i },
  { id: 'NAV_EMPLOYEES', pattern: /\b(employees?|staff\s+directory|hr)\b/i },
  { id: 'NAV_RECRUITMENT', pattern: /\b(recruitment|hiring|interviews?)\b|भर्ती/i },
  { id: 'NAV_CALENDAR', pattern: /\b(calendar|holidays?)\b|कैलेंडर/i },
  { id: 'NAV_EXAMS', pattern: /\b(exams?|unit\s+tests?|pariksha)\b|परीक्षा/i },
  { id: 'NAV_QUESTION_BANK', pattern: /\b(question\s+bank)\b/i },
  { id: 'NAV_TRANSPORT', pattern: /\b(transport|buses|routes)\b|परिवहन|बस/i },
  { id: 'NAV_VISITORS', pattern: /\b(visitors?|visitor\s+log|gate\s+pass)\b|आगंतुक/i },
  { id: 'NAV_CANDIDATES', pattern: /\b(job\s+candidates?|resumes?|cvs?)\b/i },
  { id: 'NAV_MESSAGES', pattern: /\b(messages?|inbox|sandesh)\b|संदेश/i },
  { id: 'NAV_COMMUNICATION', pattern: /\b(parent\s+messaging|communication|announcements?)\b/i },
  { id: 'NAV_INSIGHTS', pattern: /\b(insights?|analytics)\b/i },
  { id: 'NAV_SETTINGS', pattern: /\b(settings?|school\s+profile)\b|सेटिंग्स/i },
  { id: 'NAV_DASHBOARD', pattern: /\b(dashboard|home)\b|डैशबोर्ड|होम/i },
];

const INTENT_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  {
    id: 'FEE_DEFAULTERS',
    pattern: /\b(fee\s+defaulters?|defaulters?\s+list|who\s+has(?:n't|\s+not)\s+paid\s+fees?|overdue\s+fees?\s+(?:list|students?|by\s+class)|baaki\s+fees?\s+wale|fees?\s+baaki\s+wale)\b|फीस\s+बाकी\s+वाले/i,
  },
  {
    id: 'FEE_COLLECTION_PERIOD',
    pattern: /\b(today'?s\s+(?:fee\s+)?collection|this\s+month'?s\s+(?:fee\s+)?collection|fees?\s+collected\s+(?:today|this\s+month)|aaj\s+kitni\s+fees?\s+aayi)\b|आज\s+कितनी\s+फीस/i,
  },
  {
    id: 'FEE_TREND',
    pattern: /\b(fee\s+trend|fees?\s+vs\s+last\s+month|is\s+(?:fee\s+)?collection\s+improving|kal\s+kitni\s+fees?\s+aayi)\b/i,
  },
  {
    id: 'TOTAL_FEES_COLLECTED',
    pattern: /^\s*(?:what\s+is\s+the\s+)?total\s+fees?\s+collected\s*\??\s*$/i,
  },
  {
    id: 'TOTAL_FEES_OUTSTANDING',
    pattern: /^\s*(?:what\s+is\s+the\s+)?total\s+fees?\s+(?:outstanding|pending|due)\s*\??\s*$/i,
  },
  {
    id: 'FEE_SUMMARY',
    pattern: /^\s*(?:fee\s+summary|fees?\s+summary|fee\s+overview|fees?\s+status)\s*\??\s*$/i,
  },
  {
    id: 'PENDING_LEAVE_REQUESTS',
    pattern: /\b(pending\s+leaves?|pending\s+leave\s+requests?|leave\s+requests?(?:\s+pending|\s+waiting)?|leaves?\s+(?:waiting|to\s+approve|for\s+approval)|kitni\s+leaves?\s+approve|chh?utti\s+ke\s+anurodh)\b|छुट्टी\s+के\s+अनुरोध/i,
  },
  {
    id: 'TEACHERS_ON_LEAVE',
    pattern: /\b(teachers?\s+on\s+leave|who\s+is\s+on\s+leave|staff\s+on\s+leave|chh?utti\s+par\s+kaun)\b|छुट्टी\s+पर\s+कौन/i,
  },
  {
    id: 'ABSENT_TEACHERS_LIST',
    pattern: /\b(absent\s+teachers?(?:\s+today|\s+list)?|which\s+teachers?\s+are\s+absent|names?\s+of\s+absent\s+teachers?|kaun\s+se\s+teachers?\s+(?:absent|nahi\s+aaye))\b|अनुपस्थित\s+शिक्षक/i,
  },
  {
    id: 'ABSENT_STUDENTS_LIST',
    pattern: /\b(absent\s+students?(?:\s+today|\s+list)?|which\s+students?\s+are\s+absent|absent\s+bach(?:ch)?on?\s+ki\s+list)\b|अनुपस्थित\s+छात्र/i,
  },
  {
    id: 'LATE_STAFF',
    pattern: /\b(late\s+staff|late\s+teachers?|late\s+arrivals?|(?:staff|teachers?)\s+(?:are\s+|is\s+|came\s+)?late|who\s+came\s+late|kaun\s+late\s+aaya)\b/i,
  },
  {
    id: 'ATTENDANCE_TREND',
    pattern: /\b(attendance\s+trend|is\s+attendance\s+improving|pichle\s+hafte\s+se\s+attendance)\b/i,
  },
  {
    id: 'LOW_ATTENDANCE_STUDENTS',
    pattern: /\b(low\s+attendance\s+students?|students?\s+below\s+\d+%\s+attendance|irregular\s+students?|kam\s+(?:attendance|hazri)\s+wale)\b/i,
  },
  {
    id: 'HIGHEST_ATTENDANCE_CLASS',
    pattern: /\b(highest\s+attendance\s+class|which\s+class\s+has\s+(?:the\s+)?highest\s+attendance)\b/i,
  },
  {
    id: 'LOWEST_ATTENDANCE_CLASS',
    pattern: /\b(lowest\s+attendance\s+class|which\s+class\s+has\s+(?:the\s+)?lowest\s+attendance)\b/i,
  },
  {
    id: 'CLASS_ATTENDANCE_PERIOD',
    pattern: /\b(attendance\s+(?:for|of)\s+class\s+\d+\s*[a-z]?|class\s+\d+\s*[a-z]?\s+attendance)\b/i,
  },
  {
    id: 'TEACHER_ATTENDANCE',
    pattern: /^\s*(?:teacher\s+attendance(?:\s+today)?|how\s+many\s+teachers?\s+are\s+present(?:\s+today)?)\s*\??\s*$/i,
  },
  {
    id: 'ATTENDANCE_SUMMARY',
    pattern: /^\s*(?:today'?s\s+attendance|attendance\s+today|attendance\s+summary|aaj\s+ki\s+(?:attendance|upasthiti|hazri))\s*\??\s*$/i,
  },
  {
    id: 'UPCOMING_EXAMS',
    pattern: /\b(upcoming\s+exams?|next\s+exam|when\s+is\s+the\s+next\s+exam|exam\s+schedule|datesheet|exam\s+kab\s+hai|exams?\s+this\s+month)\b|आगामी\s+परीक्षा/i,
  },
  {
    id: 'EXAMS_MISSING_MARKS',
    pattern: /\b(missing\s+marks|marks\s+entry\s+pending|exams?\s+(?:without|missing)\s+marks|which\s+exams?\s+have\s+no\s+marks)\b/i,
  },
  {
    id: 'PENDING_TEST_APPROVALS',
    pattern: /\b(pending\s+(?:test|paper)\s+approvals?|tests?\s+waiting\s+for\s+(?:my\s+)?approval|papers?\s+to\s+approve|mock\s+test\s+approval)\b/i,
  },
  {
    id: 'SYLLABUS_PROGRESS',
    pattern: /\b(syllabus\s+progress|academic\s+plan\s+progress|which\s+teacher\s+is\s+behind|chapters?\s+behind\s+schedule|pichhe\s+chal\s+rahe\s+chapters?)\b/i,
  },
  {
    id: 'SUBSTITUTE_LEADERBOARD',
    pattern: /\b(substitutes?\s+(?:leaderboard|ranking)|most\s+substitutes?|sabse\s+(?:zyada|jyada)\s+substitute)\b/i,
  },
  {
    id: 'PLAN_COMPLIANCE',
    pattern: /\b(plan\s+compliance|(?:who|which\s+teachers?)\s+(?:has|have|did)(?:\s+not|n'?t)\s+tick(?:ed)?|plan\s+completion\s+today|kis\s+teacher\s+ne\s+aaj\s+ka\s+plan)\b/i,
  },
  {
    id: 'VISITORS_TODAY',
    pattern: /\b(visitors?\s+today|who\s+visited\s+today|visitors?\s+waiting|front\s+office\s+visitors?)\b/i,
  },
  {
    id: 'PENDING_FOLLOW_UPS',
    pattern: /\b(pending\s+follow[\s-]?ups?|enquiry\s+follow[\s-]?ups?|missed\s+follow[\s-]?ups?)\b/i,
  },
  {
    id: 'TODAYS_ENQUIRIES',
    pattern: /\b(today'?s\s+enquir(?:y|ies)|new\s+enquir(?:y|ies)\s+today|aaj\s+ki\s+enquir(?:y|ies))\b/i,
  },
  {
    id: 'BIRTHDAYS_TODAY',
    pattern: /\b(birthdays?\s+today|whose\s+birthday\s+is\s+today|aaj\s+kiska\s+birthday)\b/i,
  },
  {
    id: 'TRANSPORT_SUMMARY',
    pattern: /\b(transport\s+summary|bus[\s-]wise\s+students?|how\s+many\s+buses|bus\s+routes?|kitni\s+bus\s+chal\s+rahi)\b/i,
  },
  {
    id: 'PAYROLL_SUMMARY',
    pattern: /\b(payroll\s+summary|total\s+salary\s+this\s+month|salary\s+kitni\s+baaki)\b/i,
  },
  {
    id: 'EXPENSE_SUMMARY',
    pattern: /\b(expense\s+summary|expenses?\s+this\s+month|how\s+much\s+did\s+we\s+spend\s+this\s+month|expense\s+by\s+category)\b/i,
  },
  {
    id: 'STOCK_AND_ASSETS',
    pattern: /\b(low\s+stock\s+items?|stock\s+and\s+assets?|inventory\s+status|assets?\s+under\s+repair|warranty\s+expiring)\b/i,
  },
  {
    id: 'OPEN_MAINTENANCE',
    pattern: /\b(open\s+maintenance|maintenance\s+(?:requests?|tickets?|complaints?)|repair\s+tickets?\s+pending|facility\s+issues?)\b/i,
  },
  {
    id: 'PENDING_PURCHASES_EXPENSES',
    pattern: /\b(pending\s+purchase\s+approvals?|purchase\s+requests?\s+pending|expense\s+approvals?)\b/i,
  },
  {
    id: 'UPCOMING_EVENTS',
    pattern: /\b(upcoming\s+events?|next\s+holiday|upcoming\s+holidays?|is\s+there\s+any\s+function\s+this\s+month)\b/i,
  },
  {
    id: 'HOMEWORK_STATUS',
    pattern: /\b(homework\s+status|(?:what|which)\s+homework\s+(?:was|has\s+been|is)\s+(?:given|posted|assigned)|homework\s+(?:given|posted|assigned)\s+today|today'?s\s+homework|aaj\s+ka\s+homework|which\s+classes?\s+have\s+no\s+homework|no\s+homework\s+today|aaj\s+homework\s+kis)\b/i,
  },
  {
    id: 'CLASS_STRENGTH_ROSTER',
    pattern: /\b(class\s+\d+\s*[a-z]?\s+(?:strength|roster|student\s+count)|total\s+students?\s+in\s+each\s+class|strength\s+of\s+(?:each|every|all)\s+class)\b/i,
  },
  {
    id: 'FREE_TEACHERS_IN_PERIOD',
    pattern: /\b(who\s+is\s+free\s+in\s+period\s+\d+|free\s+teachers?\s+in\s+period\s+\d+|period\s+\d+\s+mein\s+kaun\s+free)\b/i,
  },
  {
    id: 'TOP_BOTTOM_STUDENTS',
    pattern: /\b(top\s+\d*\s*students?|toppers?\s+(?:in|of)\s+class|weakest\s+students?)\b/i,
  },
  {
    id: 'RESULTS_ANALYSIS',
    pattern: /\b(results?\s+analysis|pass\s+(?:percentage|%)\s+(?:of\s+each\s+class|per\s+class)|weakest\s+subject|class\s+\d+\s*[a-z]?\s+\w+\s+average)\b/i,
  },
  {
    id: 'ACCOUNT_LOGS',
    pattern: /\b(account\s+logs?|audit\s+logs?|activity\s+logs?|login\s+logs?|user\s+logs?|accountant\s+logs?)\b/i,
  },
];

// Plain imperative commands whose meaning cannot be mistaken. Deciding them in code stops them
// being answered as questions ("mark X absent" used to return X's attendance record).
// Order matters: the first match wins.
const COMMAND_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  { id: 'REVIEW_PURCHASE_REQUEST', pattern: /^(?:please\s+)?(?:approve|reject)\b.*(?:\bpurchase\b|\bPR-\d)/i },
  { id: 'REVIEW_EXPENSE', pattern: /^(?:please\s+)?approve\b.*\bexpense\b/i },
  { id: 'REVIEW_STUDENT_CHANGE_REQUEST', pattern: /^(?:please\s+)?(?:approve|reject)\b.*\b(?:change\s+request|edit\s+request|profile\s+(?:edit|change))\b/i },
  { id: 'REVIEW_LEAVE_REQUEST', pattern: /^(?:please\s+)?(?:approve|reject)\b.*\bleave\b(?!\s+it)/i },
  { id: 'REVIEW_MOCK_TEST', pattern: /^(?:please\s+)?(?:approve|reject)\b.*\b(?:mock\s+test|test\s+paper|test)\b/i },
  { id: 'MARK_STUDENT_EXCUSED', pattern: /^(?:please\s+)?mark\s+(?!all\b|everyone\b).+\b(?:excused|on\s+leave)\b/i },
  { id: 'MARK_TEACHER_ABSENT', pattern: /^(?:please\s+)?mark\s+(?!all\b|everyone\b|attendance\b|students?\b|class\b).+\babsent\b/i },
  // A reminder to every teacher about anything but attendance (which has its own action) is a notice to them.
  { id: 'SEND_NOTICE', pattern: /^(?:please\s+)?(?:remind\s+(?:all\s+)?(?:the\s+)?teachers\s+(?:to|about|that)\b|send\b(?!.*\bparents?\b).*\breminder\s+to\s+(?:all\s+)?(?:the\s+)?teachers\b)(?!.*\b(?:attendance|mark(?:ed|ing)?\s+(?:the\s+)?(?:class|register))\b)(?!.*\battendance\b)/i },
  // "parent teacher meeting" is a calendar event; any other "schedule a ... meeting" is a staff meeting.
  { id: 'CREATE_EVENT', pattern: /(?:छुट्टी|chh?utti|holiday)\s+(?:घोषित|ghoshit|declare)|^(?:please\s+)?declare\b.*\bholiday\b/i },
  { id: 'CREATE_EVENT', pattern: /^(?:please\s+)?(?:create|add|schedule|set\s+up|fix|plan)\b.*\b(?:ptm|parent[\s-]*teachers?|holiday|event|function)\b/i },
  { id: 'SCHEDULE_STAFF_MEETING', pattern: /^(?:please\s+)?(?:create|schedule|set\s+up|fix|arrange|call)\b(?!.*\bparents?\b).*\bmeeting\b/i },
  { id: 'ASSIGN_RECEPTION_TASK', pattern: /^(?:please\s+)?(?:(?:ask|tell)\s+(?!me\b).+?\s+to\s+.*\b(?:follow[\s-]?ups?|enquir\w*|visitors?|admission\s+forms?)\b|.*\breception\b.*\btask\b)/i },
];

/** The action a plainly worded command asks for, or null (questions are never commands). */
export function matchCommand(message: string): RouteDecision | null {
  const clean = message.trim();
  if (!clean || clean.endsWith('?')) return null;
  const hit = COMMAND_PATTERNS.find((c) => c.pattern.test(clean));
  return hit ? { kind: 'action', id: hit.id } : null;
}

/**
 * Zero-token routing: the concept-scoring local router (nlu/local-router.ts) first, then the
 * original hand-written patterns below as a second net. Null means "Tier 1 decides".
 * Pass `local` when the caller already ran routeLocally for this message.
 */
export function matchDeterministicRoute(message: string, role?: string, local?: LocalRoute): RouteDecision | null {
  const clean = message.trim();
  if (!clean) return null;
  // Phrasings the scorer reads as something else: "who is on leave" is not a check-in count,
  // and "who has not paid" wants names, not totals.
  if (/(?:छुट्टी पर|on leave|(?:chh?utti|leave) par)/i.test(clean) && /कौन|\b(?:who|which|kaun)\b/i.test(clean) && isIntentAllowed('TEACHERS_ON_LEAVE', role as never)) {
    return { kind: 'intent', id: 'TEACHERS_ON_LEAVE' };
  }
  if (/फीस.*(?:न|नहीं) (?:देने|दी|भरी|भरने|जमा)|fees?\s+(?:na|nahi+n?)\s+(?:dene|di|bhari|jama)/i.test(clean) && !/भेज|remind|bhej/i.test(clean) && isIntentAllowed('FEE_DEFAULTERS', role as never)) {
    return { kind: 'intent', id: 'FEE_DEFAULTERS' };
  }
  const routed = local ?? routeLocally(clean, attendanceRepository.todayString());
  const d = routed.decision;
  if (d && d.kind !== 'unsupported' && d.id && (d.kind !== 'intent' || isIntentAllowed(d.id, role as never))) {
    return { kind: d.kind, id: d.id };
  }
  return matchLegacyPatterns(clean, role);
}

/** The original hand-written patterns (kept as a second net behind the local router). */
function matchLegacyPatterns(clean: string, role?: string): RouteDecision | null {

  // Navigation requests ("open leave requests", "go to attendance", "fees page kholo")
  const navMatch = NAV_PREFIX.exec(clean) ?? NAV_SUFFIX.exec(clean);
  if (navMatch) {
    const targetPhrase = navMatch[1];
    // If asking for a count/list ("open leave requests" is ambiguous with PENDING_LEAVE_REQUESTS only when "open" means "pending"),
    // check if "open" is followed by "leave requests" or "maintenance":
    if (!/^\s*open\s+(?:leave\s+requests?|maintenance|positions?)\s*$/i.test(clean)) {
      for (const nav of NAV_KEYWORDS) {
        if (nav.pattern.test(targetPhrase)) {
          return { kind: 'navigate', id: nav.id };
        }
      }
    }
  }

  const command = matchCommand(clean);
  if (command) return command;

  // Do not hijack mutating action commands
  if (MUTATING_VERBS.test(clean)) return null;

  for (const item of INTENT_PATTERNS) {
    if (item.pattern.test(clean) && isIntentAllowed(item.id, role as never)) {
      return { kind: 'intent', id: item.id };
    }
  }

  return null;
}

/** Intents whose write-up (only when the Principal asks why / explain / suggest) uses the reasoning model. */
export const REASONING_INTENTS = new Set<string>([
  'RESULTS_ANALYSIS',
  'SYLLABUS_PROGRESS',
  'ATTENDANCE_TREND',
  'FEE_TREND',
  'BEHAVIOR_SUMMARY',
]);

/** Fast zero-LLM formatter for simple, self-contained database results so common lookups return in <50ms. */
export function formatDeterministicData(intentId: string, data: unknown, hindi: boolean, question = ''): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;

  // "0 present, 0 absent" before anyone has marked the register must not be read out as a count.
  if (d.studentsTotal === 0 && ['STUDENT_PRESENT_COUNT', 'STUDENT_ABSENT_COUNT', 'ATTENDANCE_PERCENTAGE'].includes(intentId)) {
    return hindi ? 'आज की छात्र उपस्थिति अभी दर्ज नहीं हुई है।' : "Today's student attendance has not been marked yet.";
  }
  if (d.teachersPresent === 0 && typeof d.teachersTotal === 'number' && ['TEACHER_ATTENDANCE', 'TEACHER_ABSENT_COUNT'].includes(intentId)) {
    return hindi
      ? `आज अभी तक किसी शिक्षक की हाज़िरी दर्ज नहीं हुई है (कुल ${d.teachersTotal} शिक्षक)।`
      : `No teacher has checked in yet today (${d.teachersTotal} on the roll), so I can't say who is absent.`;
  }
  // Before anyone has checked in, "absent" would be a guess: name them as not checked in yet.
  if (intentId === 'ABSENT_TEACHERS_LIST' && d.teachersPresent === 0 && Array.isArray(d.absentTeachers) && d.absentTeachers.length) {
    const names = (d.absentTeachers as { name: string; onApprovedLeave?: boolean }[])
      .map((t) => `- ${t.name}${t.onApprovedLeave ? (hindi ? ' — स्वीकृत छुट्टी' : ' — on approved leave') : ''}`).join('\n');
    return hindi
      ? `आज अभी तक किसी शिक्षक ने चेक-इन नहीं किया है। जिनका चेक-इन बाकी है:\n${names}`
      : `No teacher has checked in yet today. Not checked in so far:\n${names}`;
  }
  if (hindi) return renderTemplate(intentId, data, true, question);

  if (intentId === 'TEACHER_ATTENDANCE' && typeof d.teachersPresent === 'number' && typeof d.teachersTotal === 'number') {
    return `${d.teachersPresent} of ${d.teachersTotal} teachers are present today (${d.teachersAbsent ?? d.teachersTotal - d.teachersPresent} absent).`;
  }
  if (intentId === 'TEACHER_ABSENT_COUNT' && typeof d.teachersAbsent === 'number') {
    return `${d.teachersAbsent} ${d.teachersAbsent === 1 ? 'teacher is' : 'teachers are'} absent today.`;
  }
  if (intentId === 'STUDENT_PRESENT_COUNT' && typeof d.studentsPresent === 'number' && typeof d.studentsTotal === 'number') {
    return `${d.studentsPresent} of ${d.studentsTotal} students are present today.`;
  }
  if (intentId === 'STUDENT_ABSENT_COUNT' && typeof d.studentsAbsent === 'number') {
    return `${d.studentsAbsent} ${d.studentsAbsent === 1 ? 'student is' : 'students are'} absent today.`;
  }




  if (intentId === 'ACCOUNT_LOGS' && Array.isArray(d.recentAuditLogs)) {
    const logs = d.recentAuditLogs as Array<{ action?: string; user?: string; resource?: string; at?: string }>;
    const payments = Array.isArray(d.recentAccountPayments)
      ? (d.recentAccountPayments as Array<{ receipt?: string; amount?: number; mode?: string; by?: string }>)
      : [];
    const lines: string[] = [];
    if (logs.length > 0) {
      lines.push(`Recent Account & Audit Logs (${d.totalAuditEvents ?? logs.length} total):`);
      for (const l of logs.slice(0, 8)) {
        const when = l.at ? new Date(l.at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '';
        lines.push(`• ${l.user ?? 'User'} — ${l.action ?? 'activity'} (${l.resource ?? 'system'})${when ? ` · ${when}` : ''}`);
      }
    } else {
      lines.push('No user account/audit log events recorded yet.');
    }
    if (payments.length > 0) {
      lines.push('');
      lines.push(`Recent Fee / Account Entries (${payments.length}):`);
      for (const p of payments.slice(0, 5)) {
        lines.push(`• ${p.receipt ?? 'Receipt'}: ₹${(p.amount ?? 0).toLocaleString('en-IN')} (${p.mode ?? 'cash'})${p.by ? ` by ${p.by}` : ''}`);
      }
    }
    return lines.join('\n');
  }

  return renderTemplate(intentId, data, false, question);
}
