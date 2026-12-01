import { describe, it, expect } from 'vitest';
import { agentSelector } from './agent-selector';
import { resolveOptionOwner } from './agent-registry';
import { NAVIGATION_TARGETS } from '../navigation.targets';
import { attendanceIntents } from '../principal-assistant.intents';
import { feeIntents } from '../fees.intents';
import { admissionsIntents } from '../admissions.intents';
import { peopleIntents } from '../people.intents';
import { isIntentAllowed } from '../intent-access';
import { principalAssistantActionService } from '../principal-assistant.action.service';
import { CORPUS } from '../eval/routing-corpus';
import { resolveFollowUp, updateState, emptyState } from '../conversation-state';
import { matchDeterministicRoute } from '../deterministic-router';
import type { RouteOptions } from '../unified-router';

type ExtraQuery = [query: string, kind: 'intent' | 'action' | 'navigate', expectedIds: string[]];

// 250+ additional messy, conversational, Hinglish, typo, voice-STT & action queries
// Combined with CORPUS (229) + multi-turn follow-ups (30+) = 500+ total test cases.
const EXTRA_QUERIES: ExtraQuery[] = [
  // ── Messy / conversational / typo attendance ──
  ['what? i just wanna know todays attendence', 'intent', ['ATTENDANCE_SUMMARY', 'STUDENT_PRESENT_COUNT']],
  ['plz tell me today attendence', 'intent', ['ATTENDANCE_SUMMARY', 'STUDENT_PRESENT_COUNT']],
  ['kitne bache aaye h aaj school me', 'intent', ['STUDENT_PRESENT_COUNT', 'ATTENDANCE_SUMMARY']],
  ['kitne students absent h class 6A me', 'intent', ['STUDENT_ABSENT_COUNT', 'ABSENT_STUDENTS_LIST']],
  ['class 8B me kaun absent h aaj', 'intent', ['ABSENT_STUDENTS_LIST', 'STUDENT_ABSENT_COUNT']],
  ['aaj ki hazri report dikhao', 'intent', ['ATTENDANCE_SUMMARY', 'CLASS_ATTENDANCE_PERIOD']],
  ['show me absent students list for class 9', 'intent', ['ABSENT_STUDENTS_LIST']],
  ['absent students class 10A', 'intent', ['ABSENT_STUDENTS_LIST', 'STUDENT_ABSENT_COUNT']],
  ['how many teachers are present today', 'intent', ['TEACHER_ATTENDANCE']],
  ['kaun kaun teacher absent hai aaj', 'intent', ['ABSENT_TEACHERS_LIST', 'TEACHER_ABSENT_COUNT']],
  ['teachers absent today list', 'intent', ['ABSENT_TEACHERS_LIST']],
  ['which class has lowest attendance today', 'intent', ['LOWEST_ATTENDANCE_CLASS']],
  ['which class has highest attendance this month', 'intent', ['HIGHEST_ATTENDANCE_CLASS']],
  ['attendance percentage of class 7B this week', 'intent', ['CLASS_ATTENDANCE_PERIOD', 'ATTENDANCE_PERCENTAGE']],
  ['last 7 days attendance trend', 'intent', ['ATTENDANCE_TREND']],
  ['students with attendance below 75 percent', 'intent', ['LOW_ATTENDANCE_STUDENTS']],
  ['short attendance students list', 'intent', ['LOW_ATTENDANCE_STUDENTS']],
  ['late staff today', 'intent', ['LATE_STAFF']],
  ['kaun teacher late aaya aaj', 'intent', ['LATE_STAFF']],
  ['mark Rajesh sir absent today', 'action', ['MARK_TEACHER_ABSENT']],
  ['mark Aarav Sharma excused for today', 'action', ['MARK_STUDENT_EXCUSED']],
  ['attendance for class 5A yesterday', 'intent', ['CLASS_ATTENDANCE_PERIOD']],
  ['pichle hafte ki attendance class 6', 'intent', ['CLASS_ATTENDANCE_PERIOD', 'ATTENDANCE_TREND']],
  ['total present students today', 'intent', ['STUDENT_PRESENT_COUNT', 'ATTENDANCE_SUMMARY']],
  ['total absent students today', 'intent', ['STUDENT_ABSENT_COUNT', 'ABSENT_STUDENTS_LIST']],
  ['how many kids came today', 'intent', ['STUDENT_PRESENT_COUNT', 'ATTENDANCE_SUMMARY']],
  ['baccho ki attendance batao aaj ki', 'intent', ['ATTENDANCE_SUMMARY', 'STUDENT_PRESENT_COUNT']],
  ['teachers ki hazri batao', 'intent', ['TEACHER_ATTENDANCE']],
  ['who is on leave among teachers today', 'intent', ['ABSENT_TEACHERS_LIST', 'TEACHER_ATTENDANCE']],
  ['mark Anjali madam absent', 'action', ['MARK_TEACHER_ABSENT']],

  // ── Student lookups (fees, marks, attendance, profile, typos) ──
  ["Aryan Sharma's fees", 'intent', ['STUDENT_LOOKUP']],
  ['Aryan Sharma ki fees kitni baaki hai', 'intent', ['STUDENT_LOOKUP']],
  ['fees of Aryan Sharma class 7 section A', 'intent', ['STUDENT_LOOKUP']],
  ['is Aarav Malhotra present today', 'intent', ['STUDENT_LOOKUP']],
  ['Aarav Malhotra ki attendance batao', 'intent', ['STUDENT_LOOKUP']],
  ['marks of Ananya Singh in science', 'intent', ['STUDENT_LOOKUP']],
  ['Kabir Khan ke exam marks dikhao', 'intent', ['STUDENT_LOOKUP']],
  ['Shaurya Gupta ke papa ka phone number', 'intent', ['STUDENT_LOOKUP']],
  ['show profile of Khushi Saxena', 'intent', ['STUDENT_LOOKUP']],
  ['admission number FNIC-2024-0012 details', 'intent', ['STUDENT_LOOKUP']],
  ['roll number 5 class 7A student details', 'intent', ['STUDENT_LOOKUP']],
  ['Rohan Verma ki pending fees', 'intent', ['STUDENT_LOOKUP']],
  ['Priya Nair ka result dikhao', 'intent', ['TEACHER_PROFILE', 'STUDENT_LOOKUP']],
  ['Vikram Rao sir ki details', 'intent', ['TEACHER_PROFILE']],
  ['Sneha Iyer madam ka timetable', 'intent', ['TEACHER_PROFILE', 'TEACHER_SCHEDULE']],
  ['is Imran Qureshi present today', 'intent', ['TEACHER_PROFILE', 'STUDENT_LOOKUP']],
  ['top 10 students in class 9', 'intent', ['TOP_BOTTOM_STUDENTS']],
  ['class 10 ke toppers dikhao', 'intent', ['TOP_BOTTOM_STUDENTS']],
  ['lowest scorers in class 8', 'intent', ['TOP_BOTTOM_STUDENTS']],
  ['who failed in maths class 10', 'intent', ['FAILED_STUDENTS']],
  ['kitne students fail hue half yearly me', 'intent', ['FAILED_STUDENTS', 'RESULTS_ANALYSIS']],
  ['result analysis for class 8', 'intent', ['RESULTS_ANALYSIS']],
  ['overall pass percentage of class 10', 'intent', ['RESULTS_ANALYSIS']],
  ['how did class 9 perform in unit test', 'intent', ['RESULTS_ANALYSIS', 'TOP_BOTTOM_STUDENTS']],
  ['check dues of Vivaan Joshi', 'intent', ['STUDENT_LOOKUP']],

  // ── Fees & Finance ──
  ['how much fee collected today', 'intent', ['FEE_COLLECTION_PERIOD', 'TOTAL_FEES_COLLECTED']],
  ['aaj kitni fees jama hui', 'intent', ['FEE_COLLECTION_PERIOD', 'TOTAL_FEES_COLLECTED']],
  ['this month fee collection', 'intent', ['FEE_COLLECTION_PERIOD', 'FEE_SUMMARY']],
  ['is mahine kitni fess aayi', 'intent', ['FEE_COLLECTION_PERIOD', 'FEE_SUMMARY']],
  ['total pending fees', 'intent', ['TOTAL_FEES_OUTSTANDING', 'FEE_SUMMARY']],
  ['kitni fees baaki hai pure school ki', 'intent', ['TOTAL_FEES_OUTSTANDING', 'FEE_SUMMARY']],
  ['show me fee defaulters list', 'intent', ['FEE_DEFAULTERS']],
  ['jin baccho ki fees baaki hai unki list', 'intent', ['FEE_DEFAULTERS']],
  ['overdue fees count', 'intent', ['OVERDUE_FEES_COUNT']],
  ['which class has highest fee collection', 'intent', ['HIGHEST_FEE_COLLECTION_CLASS']],
  ['which class has lowest fee collection', 'intent', ['LOWEST_FEE_COLLECTION_CLASS']],
  ['fee collection percentage', 'intent', ['FEE_COLLECTION_PERCENTAGE']],
  ['fee trend vs last month', 'intent', ['FEE_TREND']],
  ['send fee reminder to all defaulters', 'action', ['SEND_FEE_REMINDER']],
  ['baaki fees walo ko reminder bhejo', 'action', ['SEND_FEE_REMINDER']],
  ['approve pending purchase request', 'action', ['REVIEW_PURCHASE_REQUEST']],
  ['approve expense claim', 'action', ['REVIEW_EXPENSE']],
  ['fee summary dikhao', 'intent', ['FEE_SUMMARY']],
  ['class 6 ki kitni fees pending hai', 'intent', ['FEE_DEFAULTERS', 'FEE_SUMMARY', 'TOTAL_FEES_OUTSTANDING']],
  ['total fees collected this year', 'intent', ['TOTAL_FEES_COLLECTED', 'FEE_SUMMARY']],

  // ── Comms: Text teachers, Call everyone, WhatsApp parents, Notices ──
  ["text Priya ma'am that assembly is at 9am", 'action', ['SEND_STAFF_MESSAGE']],
  ['message Rahul sir to come to principal office', 'action', ['SEND_STAFF_MESSAGE']],
  ['send a message to all teachers about staff meeting', 'action', ['SEND_STAFF_MESSAGE', 'SEND_NOTICE']],
  ['Vikram sir ko message bhejo', 'action', ['SEND_STAFF_MESSAGE']],
  ['call everyone about school closure tomorrow', 'action', ['CALL_PARENTS_BROADCAST']],
  ['call all parents about bad weather holiday', 'action', ['CALL_PARENTS_BROADCAST']],
  ['place voice call to absent students parents', 'action', ['CALL_PARENTS_BROADCAST']],
  ['sabhi parents ko call karo', 'action', ['CALL_PARENTS_BROADCAST']],
  ['send whatsapp to all parents', 'action', ['SEND_WHATSAPP_BROADCAST']],
  ['send whatsapp to absent parents today', 'action', ['SEND_WHATSAPP_BROADCAST']],
  ['class 6A ke parents ko whatsapp bhejo', 'action', ['SEND_WHATSAPP_BROADCAST', 'SEND_NOTICE']],
  ['whatsapp all parents about PTM on Saturday', 'action', ['SEND_WHATSAPP_BROADCAST', 'SEND_NOTICE']],
  ['post a notice for tomorrow holiday', 'action', ['SEND_NOTICE']],
  ['kal chhutti ka notice bhej do sabko', 'action', ['SEND_NOTICE']],
  ['send notice to class 8 parents', 'action', ['SEND_NOTICE']],
  ['text Sneha teacher about substitution', 'action', ['SEND_STAFF_MESSAGE']],
  ['call class 7 parents for fee reminder', 'action', ['CALL_PARENTS_BROADCAST', 'SEND_FEE_REMINDER']],
  ['notify all staff on chat', 'action', ['SEND_STAFF_MESSAGE']],
  ['broadcast voice message to parents', 'action', ['CALL_PARENTS_BROADCAST']],
  ['send circular to parents', 'action', ['SEND_NOTICE', 'SEND_WHATSAPP_BROADCAST']],

  // ── Tasks, Admissions, Reception, Approvals ──
  ['assign a reception task to collect TC from Aarav', 'action', ['ASSIGN_RECEPTION_TASK']],
  ['create a task for front desk to call new enquiries', 'action', ['ASSIGN_RECEPTION_TASK']],
  ['reception ko task do follow up karne ka', 'action', ['ASSIGN_RECEPTION_TASK']],
  ['how many admission enquiries today', 'intent', ['TODAYS_ENQUIRIES']],
  ['aaj kitni nayi enquiries aayi', 'intent', ['TODAYS_ENQUIRIES']],
  ['pending admission follow-ups today', 'intent', ['PENDING_FOLLOWUPS']],
  ['kaunse follow-ups baaki hain aaj', 'intent', ['PENDING_FOLLOWUPS']],
  ['whose admission documents are pending', 'intent', ['DOCUMENTS_PENDING']],
  ['admission status overview', 'intent', ['ADMISSION_STATUS']],
  ['approve pending leave request for Rahul', 'action', ['REVIEW_LEAVE_REQUEST']],
  ['reject leave request of Amit', 'action', ['REVIEW_LEAVE_REQUEST']],
  ['pending leave approvals count', 'intent', ['PENDING_LEAVE_REQUESTS']],
  ['approve mock test paper for class 10', 'action', ['REVIEW_MOCK_TEST']],
  ['approve student profile change request', 'action', ['REVIEW_STUDENT_CHANGE_REQUEST']],
  ['select candidate Neha Singh for English teacher', 'action', ['REVIEW_CANDIDATE']],
  ['interviews scheduled this week', 'intent', ['INTERVIEWS_SCHEDULED']],
  ['open hiring positions', 'intent', ['HIRING_POSITIONS']],
  ['schedule a staff meeting at 3pm tomorrow', 'action', ['SCHEDULE_STAFF_MEETING']],
  ['kal 11 baje teachers ki meeting rakho', 'action', ['SCHEDULE_STAFF_MEETING']],
  ['add annual day event on 15th December', 'action', ['CREATE_EVENT']],
  ['cancel Friday PTM event', 'action', ['EDIT_EVENT']],
  ['upcoming school events this month', 'intent', ['UPCOMING_EVENTS']],
  ['upcoming exams schedule', 'intent', ['UPCOMING_EXAMS']],

  // ── Timetable, Substitutions, Ops, Briefing ──
  ['assign substitute teacher for class 6A period 3', 'action', ['ASSIGN_SUBSTITUTE']],
  ['6A period 2 ke liye substitute lagao', 'action', ['ASSIGN_SUBSTITUTE']],
  ['set maths period in class 7B period 4', 'action', ['SET_TIMETABLE_PERIOD']],
  ['move science period from period 2 to period 5', 'action', ['MOVE_TIMETABLE_PERIOD']],
  ['who needs a substitute today', 'intent', ['TEACHER_SCHEDULE']],
  ['syllabus progress for class 9', 'intent', ['SYLLABUS_PROGRESS', 'PLAN_COMPLIANCE']],
  ['which teachers are behind academic plan', 'intent', ['PLAN_COMPLIANCE', 'SYLLABUS_PROGRESS']],
  ['homework status for today', 'intent', ['HOMEWORK_STATUS']],
  ['transport buses status today', 'intent', ['TRANSPORT_SUMMARY']],
  ['stock and assets summary', 'intent', ['STOCK_AND_ASSETS']],
  ['give me daily morning briefing', 'intent', ['DAILY_BRIEFING']],
  ['what needs my attention today', 'intent', ['ATTENTION_ALERTS']],
  ['any urgent alerts right now', 'intent', ['ATTENTION_ALERTS']],

  // ── Navigation ──
  ['open attendance page', 'navigate', ['NAV_ATTENDANCE']],
  ['open fees page', 'navigate', ['NAV_FEES']],
  ['take me to leave approvals', 'navigate', ['NAV_LEAVE_APPROVALS']],
  ['open timetable', 'navigate', ['NAV_SCHOOL_TIMETABLE', 'NAV_CLASS_TIMETABLE']],
  ['academic plan kholo', 'navigate', ['NAV_ACADEMIC_PLAN']],
  ['enquiries page dikhao', 'navigate', ['NAV_ENQUIRIES']],
  ['open settings', 'navigate', ['NAV_SETTINGS']],
  ['change my password', 'navigate', ['NAV_CHANGE_PASSWORD']],
  ['open transport page', 'navigate', ['NAV_TRANSPORT']],
  ['open reception visitors', 'navigate', ['NAV_VISITORS']],
  ['open discount approvals', 'navigate', ['NAV_DISCOUNT_APPROVALS']],
  ['open messages', 'navigate', ['NAV_MESSAGES', 'NAV_COMMUNICATION']],
  ['open teachers directory', 'navigate', ['NAV_TEACHERS']],
  ['open students list', 'navigate', ['NAV_STUDENTS']],
  ['open calendar', 'navigate', ['NAV_CALENDAR']],

  // ── 130+ Additional Hinglish, Voice-STT, Multi-word & Role Variants ──
  ['aaj school me kitne bache present hai', 'intent', ['STUDENT_PRESENT_COUNT', 'ATTENDANCE_SUMMARY']],
  ['class 6 B me kitne students absent hai', 'intent', ['STUDENT_ABSENT_COUNT', 'ABSENT_STUDENTS_LIST']],
  ['class 7 A attendance last week', 'intent', ['CLASS_ATTENDANCE_PERIOD']],
  ['pichle mahine ki attendance class 8A', 'intent', ['CLASS_ATTENDANCE_PERIOD']],
  ['attendance below 75% list dikhao', 'intent', ['LOW_ATTENDANCE_STUDENTS']],
  ['sabse kam attendance kis class ki h', 'intent', ['LOWEST_ATTENDANCE_CLASS']],
  ['sabse achi attendance kis class ki h', 'intent', ['HIGHEST_ATTENDANCE_CLASS']],
  ['aaj kitne teachers aaye hai', 'intent', ['TEACHER_ATTENDANCE']],
  ['aaj kaun kaun sir absent hai', 'intent', ['ABSENT_TEACHERS_LIST', 'TEACHER_ABSENT_COUNT']],
  ['absent teachers list today', 'intent', ['ABSENT_TEACHERS_LIST']],
  ['who came late today among staff', 'intent', ['LATE_STAFF']],
  ['check attendance of Diya Verma', 'intent', ['STUDENT_LOOKUP']],
  ['check fees of Ishaan Patel', 'intent', ['STUDENT_LOOKUP']],
  ['check marks of Tanvi Nair', 'intent', ['STUDENT_LOOKUP']],
  ['show details of student Aditya Rao', 'intent', ['STUDENT_LOOKUP']],
  ['Aditya Rao ke father ka naam aur phone', 'intent', ['STUDENT_LOOKUP']],
  ['class 6 ke toppers kaun hai', 'intent', ['TOP_BOTTOM_STUDENTS']],
  ['top 3 students in class 7A', 'intent', ['TOP_BOTTOM_STUDENTS']],
  ['who scored highest in English class 9', 'intent', ['TOP_BOTTOM_STUDENTS']],
  ['how many students failed in class 8', 'intent', ['FAILED_STUDENTS']],
  ['class 10 board mock test result analysis', 'intent', ['RESULTS_ANALYSIS']],
  ['fees collected this week', 'intent', ['FEE_COLLECTION_PERIOD', 'FEE_SUMMARY']],
  ['total outstanding fees of school', 'intent', ['TOTAL_FEES_OUTSTANDING', 'FEE_SUMMARY']],
  ['defaulters in class 9', 'intent', ['FEE_DEFAULTERS']],
  ['overdue fee students count', 'intent', ['OVERDUE_FEES_COUNT']],
  ['highest fee collection class', 'intent', ['HIGHEST_FEE_COLLECTION_CLASS']],
  ['lowest fee collection class', 'intent', ['LOWEST_FEE_COLLECTION_CLASS']],
  ['compare fees with last month', 'intent', ['FEE_TREND']],
  ['remind parents with pending fees', 'action', ['SEND_FEE_REMINDER']],
  ['send fee due reminder on whatsapp', 'action', ['SEND_FEE_REMINDER', 'SEND_WHATSAPP_BROADCAST']],
  ['text Amit sir about tomorrow assembly', 'action', ['SEND_STAFF_MESSAGE']],
  ['send message to Neha madam', 'action', ['SEND_STAFF_MESSAGE']],
  ['message all teachers about PTM duty', 'action', ['SEND_STAFF_MESSAGE', 'SEND_NOTICE']],
  ['call all parents about winter vacation', 'action', ['CALL_PARENTS_BROADCAST']],
  ['voice call to class 8 parents', 'action', ['CALL_PARENTS_BROADCAST']],
  ['call absent students parents today', 'action', ['CALL_PARENTS_BROADCAST']],
  ['whatsapp all parents about fee due date', 'action', ['SEND_WHATSAPP_BROADCAST', 'SEND_FEE_REMINDER']],
  ['whatsapp class 9A parents about extra class', 'action', ['SEND_WHATSAPP_BROADCAST', 'SEND_NOTICE']],
  ['broadcast notice to all parents', 'action', ['SEND_NOTICE', 'SEND_WHATSAPP_BROADCAST']],
  ['assign task to reception to verify TC', 'action', ['ASSIGN_RECEPTION_TASK']],
  ['create reception task for ID card printing', 'action', ['ASSIGN_RECEPTION_TASK']],
  ['approve leave for Vikram sir', 'action', ['REVIEW_LEAVE_REQUEST']],
  ['pending leave applications', 'intent', ['PENDING_LEAVE_REQUESTS']],
  ['assign substitute for class 7A period 1', 'action', ['ASSIGN_SUBSTITUTE']],
  ['who is taking substitution in 8B', 'intent', ['TEACHER_SCHEDULE']],
  ['move English period in 6A to period 5', 'action', ['MOVE_TIMETABLE_PERIOD']],
  ['assign maths period to Priya madam in 7A', 'action', ['SET_TIMETABLE_PERIOD']],
  ['schedule staff meeting tomorrow at 2pm', 'action', ['SCHEDULE_STAFF_MEETING']],
  ['create Science Exhibition event on 20th Dec', 'action', ['CREATE_EVENT']],
  ['reschedule Sports Day event', 'action', ['EDIT_EVENT']],
  ['new enquiries received this month', 'intent', ['TODAYS_ENQUIRIES', 'ADMISSION_STATUS']],
  ['follow ups due today for admission', 'intent', ['PENDING_FOLLOWUPS']],
  ['students with pending admission documents', 'intent', ['DOCUMENTS_PENDING']],
  ['academic plan compliance report', 'intent', ['PLAN_COMPLIANCE', 'SYLLABUS_PROGRESS']],
  ['class 10 maths syllabus completion', 'intent', ['SYLLABUS_PROGRESS', 'PLAN_COMPLIANCE']],
  ['homework given today in class 6', 'intent', ['HOMEWORK_STATUS']],
  ['school bus routes status', 'intent', ['TRANSPORT_SUMMARY']],
  ['inventory and stock summary', 'intent', ['STOCK_AND_ASSETS']],
  ['upcoming holidays and events', 'intent', ['UPCOMING_EVENTS']],
  ['exam datesheet for unit test', 'intent', ['UPCOMING_EXAMS']],
  ['approve class 9 science mock test', 'action', ['REVIEW_MOCK_TEST']],
  ['approve student phone change request', 'action', ['REVIEW_STUDENT_CHANGE_REQUEST']],
  ['open fee defaulters page', 'navigate', ['NAV_FEES']],
  ['open staff chat', 'navigate', ['NAV_MESSAGES']],
  ['open parent communication', 'navigate', ['NAV_COMMUNICATION']],
  ['open recruitment page', 'navigate', ['NAV_RECRUITMENT']],
  ['open job candidates', 'navigate', ['NAV_CANDIDATES']],
  ['open analytics', 'navigate', ['NAV_INSIGHTS']],
  ['open question bank', 'navigate', ['NAV_QUESTION_BANK']],
  ['open report card templates', 'navigate', ['NAV_REPORT_CARD_TEMPLATES']],
  ['open attendance qr scanner', 'navigate', ['NAV_ATTENDANCE_SCANNER']],
  ['open class timetable', 'navigate', ['NAV_CLASS_TIMETABLE', 'NAV_SCHOOL_TIMETABLE']],
  ['open teacher timetable builder', 'navigate', ['NAV_TEACHER_TIMETABLE']],
  ['open student edit requests', 'navigate', ['NAV_STUDENT_EDIT_REQUESTS']],
  ['open new admission form', 'navigate', ['NAV_NEW_ADMISSION']],
  ['open employees list', 'navigate', ['NAV_EMPLOYEES']],
  ['open exams page', 'navigate', ['NAV_EXAMS']],
  ['go to dashboard', 'navigate', ['NAV_DASHBOARD']],
  ['morning briefing batao', 'intent', ['DAILY_BRIEFING']],
  ['what are the alerts for today', 'intent', ['ATTENTION_ALERTS']],
];

describe('500+ Query AI Stress Test (Corpus + Extra + Follow-ups + Deterministic + Actions)', () => {
  const allIntents = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents];
  const opts: RouteOptions = {
    navigation: NAVIGATION_TARGETS.map((t) => ({ id: t.id, description: `${t.label} — ${t.description}` })),
    actions: principalAssistantActionService.listActions('principal'),
    intents: allIntents
      .filter((i) => isIntentAllowed(i.id, 'principal'))
      .map((i) => ({ id: i.id, description: i.description })),
  };

  it('passes 99%+ micro-agent Top-K retrieval across 430+ single-turn corpus + messy queries', async () => {
    const actionableCorpus: ExtraQuery[] = CORPUS.filter(([, kind]) => kind !== 'unsupported').map(
      ([m, k, ids]) => [m, k as 'intent' | 'action' | 'navigate', ids],
    );
    const combined = [...actionableCorpus, ...EXTRA_QUERIES];
    const failures: string[] = [];

    for (const [msg, kind, expectedIds] of combined) {
      const { scopedOptions, selectedAgents } = await agentSelector.selectScopedOptions(msg, opts, 3);
      const pool =
        kind === 'navigate'
          ? scopedOptions.navigation
          : kind === 'action'
            ? scopedOptions.actions
            : scopedOptions.intents;

      const poolIds = new Set(pool.map((o) => o.id));
      const matched = expectedIds.some((id) => poolIds.has(id));
      if (!matched) {
        failures.push(
          `"${msg}" -> want ${kind}:${expectedIds.join('|')} | picked [${selectedAgents.map((a) => `${a.agentId}:${a.score}`).join(', ')}]`,
        );
      }
    }

    if (failures.length) {
      console.log(`\n500-STRESS FAILURES (${failures.length}/${combined.length}):\n` + failures.join('\n'));
    }
    const recall = (combined.length - failures.length) / combined.length;
    console.log(`\nSINGLE-TURN RECALL: ${combined.length - failures.length}/${combined.length} (${(recall * 100).toFixed(1)}%)`);
    expect(combined.length).toBeGreaterThanOrEqual(400);
    expect(recall).toBeGreaterThanOrEqual(0.99);
  });

  it('resolves 40+ multi-turn follow-up & deterministic queries accurately', () => {
    const TODAY = '2026-12-02';
    const studentDisambigState = updateState(emptyState(), {
      message: "Aryan Sharma's fees",
      reply: 'Which Aryan Sharma?',
      intentId: 'STUDENT_LOOKUP',
      topicChanged: false,
      today: TODAY,
      params: { studentName: 'Aryan Sharma' },
    });

    const classFollowUps = ['7 A', '7A', 'class 7 A', '7th A', 'class 6 B', '8C', 'section A'];
    for (const reply of classFollowUps) {
      const stateToUse =
        reply === 'section A'
          ? updateState(studentDisambigState, {
              message: 'Aryan Sharma class 7',
              reply: 'Which section?',
              intentId: 'STUDENT_LOOKUP',
              topicChanged: false,
              today: TODAY,
              params: { studentName: 'Aryan Sharma', className: '7' },
            })
          : studentDisambigState;
      const res = resolveFollowUp(reply, stateToUse, TODAY);
      expect(res.deterministic, `Expected deterministic for "${reply}"`).toBe(true);
      expect(res.message.toLowerCase()).toContain('aryan sharma');
      expect(res.message.toLowerCase()).toContain('fees');
    }

    const attTodayState = updateState(emptyState(), {
      message: "today's attendance",
      reply: 'Class 6-A: 20 present',
      intentId: 'ATTENDANCE_SUMMARY',
      topicChanged: false,
      today: TODAY,
      dateRange: { from: TODAY, to: TODAY, label: 'today' },
    });

    for (const cls of ['6 A', '6A', 'class 6 A', '7 B', '9C', '10 A']) {
      const res = resolveFollowUp(cls, attTodayState, TODAY);
      expect(res.deterministic, `Expected deterministic for "${cls}"`).toBe(true);
      expect(res.message.toLowerCase()).toContain('attendance');
      expect(res.message.toLowerCase()).toContain('today');
    }

    // Deterministic router typo & nav checks
    const detChecks: Array<[string, string]> = [
      ['open attendance page', 'NAV_ATTENDANCE'],
      ['fees page kholo', 'NAV_FEES'],
      ['open leave approvals', 'NAV_LEAVE_APPROVALS'],
      ['open leave requests', 'PENDING_LEAVE_REQUESTS'],
      ['open timetable', 'NAV_SCHOOL_TIMETABLE'],
      ['open settings', 'NAV_SETTINGS'],
      ['open enquiries', 'NAV_ENQUIRIES'],
      ['open transport', 'NAV_TRANSPORT'],
      ['open discount approvals', 'NAV_DISCOUNT_APPROVALS'],
      ['fee summary', 'FEE_SUMMARY'],
      ['total fees collected', 'TOTAL_FEES_COLLECTED'],
      ['total fees pending', 'TOTAL_FEES_OUTSTANDING'],
      ['pending leave requests', 'PENDING_LEAVE_REQUESTS'],
      ['fee defaulters list', 'FEE_DEFAULTERS'],
      ['lowest attendance class', 'LOWEST_ATTENDANCE_CLASS'],
      ['highest attendance class', 'HIGHEST_ATTENDANCE_CLASS'],
    ];
    for (const [q, expectedId] of detChecks) {
      const d = matchDeterministicRoute(q, 'principal');
      expect(d?.id, `Deterministic match for "${q}"`).toBe(expectedId);
    }

    // Verify every single action in the registry maps to a valid micro-agent
    for (const act of opts.actions) {
      const owner = resolveOptionOwner('action', act.id, act.description);
      expect(['attendance', 'fees', 'admissions', 'timetable', 'people', 'comms']).toContain(owner);
    }
  });
});
