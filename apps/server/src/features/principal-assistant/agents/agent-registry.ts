import { AgentCapabilityDoc, MicroAgentId } from './agent.types';

/**
 * Registry of specialized micro-agents for SchoolOS.
 * Each micro-agent owns a coherent domain slice of intents, actions, and screens.
 */
export const MICRO_AGENTS: AgentCapabilityDoc[] = [
  {
    agentId: 'attendance',
    name: 'AttendanceAgent',
    description:
      'Student and teacher attendance counts, present/absent lists, attendance percentage, highest/lowest attendance classes, and marking attendance.',
    examples: [
      "Today's attendance summary",
      'How many students are absent in class 6A',
      'aaj kitne bache absent hain',
      'upasthiti hazri report class 7',
      'Which teachers are absent today',
      'Lowest attendance class this month',
    ],
    keywords: [
      'attendance', 'present', 'absent', 'hazri', 'upasthiti', 'absentees',
      'bache', 'bachche', 'students', 'teacher', 'defaulter', 'marked',
      'cleaner', 'cleaners', 'peon', 'peons', 'driver', 'drivers', 'non-teaching', 'support',
    ],
    idPrefixes: [
      'ATTENDANCE_', 'STUDENT_PRESENT', 'STUDENT_ABSENT', 'TEACHER_ATTENDANCE',
      'TEACHER_ABSENT', 'HIGHEST_ATTENDANCE', 'LOWEST_ATTENDANCE', 'CLASS_ATTENDANCE',
      'MARK_ATTENDANCE', 'REMIND_UNMARKED_ATTENDANCE', 'MARK_TEACHER_ABSENT', 'MARK_STUDENT_EXCUSED', 'ALL_STAFF_ATTENDANCE',
    ],
  },
  {
    agentId: 'fees',
    name: 'FeesFinanceAgent',
    description:
      'Fee collection totals, outstanding/pending fees, overdue defaulters, collection percentage, fee receipts, discounts, and class-wise fee performance.',
    examples: [
      'How much fee has been collected this month',
      'List of fee defaulters',
      'fees kitni baaki hai',
      'shulk bakaya pending dues',
      'Approve fee discount request',
      'Lowest fee collection class',
    ],
    keywords: [
      'fee', 'fees', 'fess', 'shulk', 'dues', 'pending', 'outstanding', 'bakaya',
      'baaki', 'defaulter', 'defaulters', 'overdue', 'collected', 'collection',
      'discount', 'receipt', 'payment', 'invoice', 'payroll',
    ],
    idPrefixes: [
      'FEE_', 'TOTAL_FEES', 'OVERDUE_FEES', 'HIGHEST_FEE', 'LOWEST_FEE',
      'APPROVE_DISCOUNT', 'REJECT_DISCOUNT', 'RECORD_FEE', 'SEND_FEE_REMINDER',
      'REVIEW_PURCHASE_REQUEST', 'REVIEW_EXPENSE',
    ],
  },
  {
    agentId: 'admissions',
    name: 'AdmissionsReceptionAgent',
    description:
      'Admission enquiries, today enquiries, pending follow-ups, missing documents, admission status, visitor log, and front-office reception tasks.',
    examples: [
      'How many admission enquiries today',
      'Pending follow-ups for admissions',
      'Who has documents pending',
      'Admission status overview',
      'Log a visitor at reception',
      'Schedule parent visit',
    ],
    keywords: [
      'admission', 'admissions', 'enquiry', 'enquiries', 'inquiry', 'lead', 'leads',
      'followup', 'follow-up', 'followups', 'document', 'documents', 'visitor',
      'visitors', 'reception', 'prospect', 'onboarding', 'task', 'tasks', 'todo',
    ],
    idPrefixes: [
      'TODAYS_ENQUIRIES', 'PENDING_FOLLOWUPS', 'DOCUMENTS_PENDING', 'ADMISSION_',
      'CREATE_ENQUIRY', 'LOG_VISITOR', 'FOLLOW_UP', 'RECEPTION_', 'ASSIGN_RECEPTION_TASK',
    ],
  },
  {
    agentId: 'timetable',
    name: 'TimetableSubAgent',
    description:
      'Class timetables, teacher schedules, uncovered periods, assigning substitute teachers, and moving or swapping class periods.',
    examples: [
      'Assign a substitute teacher for class 6A',
      'Who needs a substitute today',
      'Move maths period to 4th slot',
      'Show timetable for class 8B',
      'Substitute teacher arrangement tomorrow',
    ],
    keywords: [
      'timetable', 'schedule', 'period', 'periods', 'slot', 'substitute',
      'substitution', 'uncovered', 'swap', 'move', 'assign', 'proxy',
    ],
    idPrefixes: [
      'SUBSTITUTION', 'TIMETABLE', 'ASSIGN_SUBSTITUTE', 'MOVE_PERIOD', 'ASSIGN_TEACHER',
      'SET_TIMETABLE_PERIOD', 'MOVE_TIMETABLE_PERIOD',
    ],
  },
  {
    agentId: 'people',
    name: 'PeopleApprovalsAgent',
    description:
      'Student lookup, teacher/staff profile, pending leave approvals, test approvals, daily briefing, attention alerts, and internal staff directory.',
    examples: [
      'Look up student Aarav Sharma',
      'Is Imran Qureshi present today',
      'Pending leave requests',
      'Approve leave for Priya Nair',
      'Daily morning briefing',
      'What needs my attention today',
    ],
    keywords: [
      'student', 'teacher', 'staff', 'profile', 'lookup', 'leave', 'chhutti',
      'chutti', 'avkash', 'approve', 'approval', 'reject', 'briefing', 'alert',
      'alerts', 'attention', 'test', 'exam', 'exams', 'marks', 'parent',
      'topper', 'toppers', 'top', 'lowest', 'scored', 'result', 'results',
      'pass', 'percentage', 'maths', 'science', 'roll', 'history', 'details',
      'sir', 'madam', 'interview', 'interviews', 'hiring', 'post', 'stock',
      'assets', 'event', 'events', 'holiday', 'meeting', 'summary', 'dhyan',
      'zaroori', 'candidate', 'fail', 'failed', 'syllabus', 'homework', 'bus', 'transport',
      'academic', 'plan', 'behind', 'ptm', 'rakho', 'cancel', 'sports',
    ],
    idPrefixes: [
      'STUDENT_LOOKUP', 'TEACHER_PROFILE', 'STAFF_', 'LEAVE_', 'APPROVE_LEAVE',
      'REJECT_LEAVE', 'APPROVE_TEST', 'REVIEW_LEAVE_REQUEST', 'REVIEW_MOCK_TEST',
      'REVIEW_STUDENT_CHANGE_REQUEST', 'MORNING_BRIEFING', 'ATTENTION_ALERTS',
      'DAILY_BRIEFING', 'CREATE_MEETING', 'SCHEDULE_STAFF_MEETING', 'SCHEDULE_MEETING',
      'TOP_BOTTOM_STUDENTS', 'RESULTS_ANALYSIS', 'FAILED_STUDENTS',
      'INTERVIEWS_SCHEDULED', 'HIRING_POSITIONS', 'STOCK_AND_ASSETS',
      'UPCOMING_EVENTS', 'UPCOMING_EXAMS', 'CREATE_EVENT', 'EDIT_EVENT', 'REVIEW_CANDIDATE',
      'SYLLABUS_PROGRESS', 'PLAN_COMPLIANCE', 'HOMEWORK_STATUS', 'TRANSPORT_SUMMARY',
    ],
  },
  {
    agentId: 'comms',
    name: 'CommsBroadcastAgent',
    description:
      'Sending WhatsApp messages, placing AI voice calls, broadcasting notices to all parents or absent parents, and messaging teachers or staff.',
    examples: [
      'Send WhatsApp to absent parents',
      'Call all parents about school closure',
      'Message Priya Sharma on staff chat',
      'Send fee reminder on WhatsApp',
      'Broadcast notice to class 6A parents',
    ],
    keywords: [
      'whatsapp', 'call', 'voice', 'broadcast', 'message', 'msg', 'send', 'text',
      'bhejo', 'notify', 'notification', 'notice', 'circular', 'announcement',
      'sms', 'remind', 'reminder', 'phone', 'ptm', 'parents', 'everyone', 'bolo', 'bata',
      'credit', 'credits', 'limit', 'minutes',
    ],
    idPrefixes: [
      'SEND_WHATSAPP', 'BULK_WHATSAPP', 'BULK_CALL', 'VOICE_CALL', 'MESSAGE_STAFF',
      'SEND_STAFF_MESSAGE', 'SEND_NOTICE', 'BROADCAST', 'CALL_PARENT', 'CALL_PARENTS_BROADCAST',
      'WHATSAPP_PARENT', 'SEND_FEE_REMINDER', 'WHATSAPP_CALLING_STATUS',
    ],
  },
  {
    agentId: 'navigation',
    name: 'NavigationAgent',
    description:
      'Opening or navigating to a specific SchoolOS page, screen, report, or settings view.',
    examples: [
      'Open attendance page',
      'Take me to leave requests',
      'fees page dikhao',
      'kholo timetable',
      'Go to settings',
    ],
    keywords: [
      'open', 'kholo', 'dikhao', 'show', 'page', 'screen', 'navigate',
      'go', 'take', 'settings', 'password', 'reports', 'portal', 'dashboard',
    ],
    idPrefixes: ['NAV_', 'OPEN_', 'GO_TO_'],
  },
];

const AGENT_BY_ID = new Map<MicroAgentId, AgentCapabilityDoc>(
  MICRO_AGENTS.map((a) => [a.agentId, a]),
);

/**
 * Determines which micro-agent owns a given router option (`navigate`, `action`, or `intent`).
 * Matches by explicit ID prefixes first, then falls back to description keyword matching.
 */
export function resolveOptionOwner(
  kind: 'navigate' | 'action' | 'intent',
  id: string,
  description: string,
): MicroAgentId {
  if (kind === 'navigate') return 'navigation';

  const upperId = id.toUpperCase();
  for (const agent of MICRO_AGENTS) {
    if (agent.idPrefixes.some((p) => upperId.startsWith(p))) {
      return agent.agentId;
    }
  }

  const lowerDesc = `${id} ${description}`.toLowerCase();
  let bestAgent: MicroAgentId = 'people';
  let bestHits = 0;
  for (const agent of MICRO_AGENTS) {
    if (agent.agentId === 'navigation') continue;
    let hits = 0;
    for (const kw of agent.keywords) {
      if (lowerDesc.includes(kw)) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestAgent = agent.agentId;
    }
  }
  return bestAgent;
}

export function getAgentCapability(agentId: MicroAgentId): AgentCapabilityDoc | undefined {
  return AGENT_BY_ID.get(agentId);
}
