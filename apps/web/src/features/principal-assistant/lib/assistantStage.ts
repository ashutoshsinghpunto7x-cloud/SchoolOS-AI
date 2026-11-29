// "Live demo" of what the assistant is doing: a cursor glides to the right spot on
// the real screen, clicks it, and types the value - so the person watching can
// follow along instead of just reading a chat reply.

export interface AssistantDemo {
  /** CSS selector of the element to point at (waited for, since the screen may still be loading). */
  selector: string;
  /** Text typed out next to the cursor, e.g. "Maths - Rahul Verma". */
  typeText?: string;
  /** Small caption shown with the cursor, e.g. "Opening the timetable...". */
  caption?: string;
  /** Click the element for real once the cursor lands (used when only a harmless open/focus is needed). */
  click?: boolean;
}

export const ASSISTANT_DEMO_EVENT = 'schoolos:assistant-demo';

export function playAssistantDemo(demo: AssistantDemo): void {
  window.dispatchEvent(new CustomEvent<AssistantDemo>(ASSISTANT_DEMO_EVENT, { detail: demo }));
}

/** Screen that shows the result of each assistant action. */
export const ACTION_SCREEN: Record<string, string> = {
  SET_TIMETABLE_PERIOD: '/timetable/school',
  MOVE_TIMETABLE_PERIOD: '/timetable/school',
  ASSIGN_SUBSTITUTE: '/timetable/substitutes',
  REVIEW_LEAVE_REQUEST: '/principal/leave-approvals',
  MARK_TEACHER_ABSENT: '/principal/teachers-summary',
  CREATE_EVENT: '/calendar',
  EDIT_EVENT: '/calendar',
  SCHEDULE_STAFF_MEETING: '/calendar',
  SEND_STAFF_MESSAGE: '/messages',
  SEND_NOTICE: '/communication',
  SEND_FEE_REMINDER: '/fees',
  REVIEW_STUDENT_CHANGE_REQUEST: '/principal/approvals',
  REVIEW_MOCK_TEST: '/principal/test-approvals',
  REVIEW_CANDIDATE: '/principal/recruitment',
  ASSIGN_RECEPTION_TASK: '/reception/tasks',
  MARK_STUDENT_EXCUSED: '/attendance',
};

type Field = { key: string; value: unknown };
const fieldValue = (fields: Field[], key: string): string => String(fields.find((f) => f.key === key)?.value ?? '').trim();

/** Where the cursor should point for an action. Falls back to the page heading. */
export function demoTargetFor(actionId: string, fields: Field[], phase: 'preview' | 'done'): AssistantDemo {
  if (actionId === 'SET_TIMETABLE_PERIOD') {
    const cls = fieldValue(fields, 'className');
    const sec = fieldValue(fields, 'section');
    const period = fieldValue(fields, 'period');
    const subject = fieldValue(fields, 'subject');
    const teacher = fieldValue(fields, 'teacherName');
    return {
      selector: `[data-assistant-class="${CSS.escape(cls)}"][data-assistant-section="${CSS.escape(sec)}"][data-assistant-period="${CSS.escape(period)}"]`,
      caption: phase === 'preview' ? `Class ${cls}-${sec}, Period ${period}` : 'Saving...',
      typeText: phase === 'done' ? [subject, teacher].filter(Boolean).join(' - ') : undefined,
    };
  }
  return { selector: 'main h1, h1', caption: phase === 'preview' ? 'Opening the screen...' : 'Done' };
}
