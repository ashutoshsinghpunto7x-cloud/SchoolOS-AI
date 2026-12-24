// "Live demo" of what the assistant is doing: the real screen opens, a cursor glides to the
// spot being changed and fills it in field by field (typing each value letter by letter), then
// the edited area stays highlighted until the person approves or cancels.

export interface DemoField { label: string; value: string }

export type AssistantDemoEvent =
  | { kind: 'start'; selector: string; title: string; fields: DemoField[] }
  | { kind: 'saving' }
  | { kind: 'done'; text?: string }
  | { kind: 'cancel' };

export const ASSISTANT_DEMO_EVENT = 'schoolos:assistant-demo';

export function playAssistantDemo(event: AssistantDemoEvent): void {
  window.dispatchEvent(new CustomEvent<AssistantDemoEvent>(ASSISTANT_DEMO_EVENT, { detail: event }));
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
  REMIND_UNMARKED_ATTENDANCE: '/attendance',
};

type Field = { key: string; label?: string; value: unknown };
const clip = (v: string, n = 56): string => (v.length > n ? `${v.slice(0, n - 1)}…` : v);
const asText = (v: unknown): string => (Array.isArray(v) ? v.join(', ') : String(v ?? '')).trim();

/** Which field's value names the thing on screen to point at (a person, an event...), per action. */
const TEXT_ANCHOR_KEY: Record<string, string> = {
  REVIEW_LEAVE_REQUEST: 'teacherName',
  MARK_TEACHER_ABSENT: 'teacherName',
  REVIEW_CANDIDATE: 'candidateName',
  EDIT_EVENT: 'titleQuery',
  MARK_STUDENT_EXCUSED: 'studentName',
  REVIEW_STUDENT_CHANGE_REQUEST: 'query',
  REVIEW_MOCK_TEST: 'query',
  REVIEW_EXPENSE: 'query',
  REVIEW_PURCHASE_REQUEST: 'query',
};

/** The element the cursor should walk to for an action: the exact cell/card when we can find it, else the page heading. */
function anchorSelector(actionId: string, fields: Field[]): string {
  const get = (k: string) => asText(fields.find((f) => f.key === k)?.value);
  if (actionId === 'SET_TIMETABLE_PERIOD') {
    return `[data-assistant-class="${CSS.escape(get('className'))}"][data-assistant-section="${CSS.escape(get('section'))}"][data-assistant-period="${CSS.escape(get('period'))}"]`;
  }
  const textKey = TEXT_ANCHOR_KEY[actionId];
  const text = textKey ? get(textKey) : '';
  return text ? `text:${text} ||| main h1` : 'main h1';
}

/** Builds the "start" demo event from an action's preview card. */
export function buildStartDemo(actionId: string, title: string, fields: Field[]): AssistantDemoEvent {
  return {
    kind: 'start',
    selector: anchorSelector(actionId, fields),
    title,
    fields: fields
      .map((f) => ({ label: f.label ?? f.key, value: clip(asText(f.value)) }))
      .filter((f) => f.value !== ''),
  };
}
