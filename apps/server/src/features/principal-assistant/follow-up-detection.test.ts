import { describe, it, expect } from 'vitest';
import { emptyState, resolveFollowUp, updateState, ConversationState, TurnOutcome } from './conversation-state';

const TODAY = '2026-12-04';

const after = (o: Partial<TurnOutcome>): ConversationState =>
  updateState(emptyState(), { message: 'x', reply: 'ok', intentId: null, topicChanged: false, today: TODAY, ...o });

const class8 = () => after({ message: 'Top 5 students in class 8', intentId: 'TOP_BOTTOM_STUDENTS', params: { className: '8' } });
const rahul = () => after({ message: 'Tell me about teacher Rahul Verma', intentId: 'TEACHER_PROFILE', params: { teacherName: 'Rahul Verma' } });
const aarav = () => after({
  message: 'Tell me about student Aarav', intentId: 'STUDENT_LOOKUP', params: { studentName: 'Aarav' },
  matchedStudent: { name: 'Aarav Malhotra', className: '6', section: 'A' },
});
const askedWhichExam = () => after({
  message: 'Show results of class 7', reply: 'Please specify which exam or subject you would like to see for Class 7.',
});

// A complete question must be answered on its own: no old class, teacher or student, and no AI rewrite.
const STANDALONE = [
  'Behaviour summary',
  'Show results of class 7',
  'Show fee collection summary',
  'Which teachers have not ticked their plan?',
  'Which students have not paid their fees?',
  'Which exams are coming up?',
  'Any birthdays today?',
  'Are there any pending leave requests?',
  'Who is on leave today?',
  'Who is free in period 3?',
  'Attendance trend this week',
  'Pending admission forms',
  'Syllabus progress',
  'Transport summary',
  'How many visitors came today?',
  'Give me my morning briefing',
  'aaj kitne bachche aaye?',
];

describe('a complete question does not inherit the previous topic', () => {
  for (const [label, state] of [['class 8', class8], ['teacher', rahul], ['student', aarav], ['a clarifying question', askedWhichExam]] as const) {
    it(`after ${label}`, () => {
      for (const q of STANDALONE) {
        const r = resolveFollowUp(q, state(), TODAY);
        expect({ q, message: r.message, carried: r.carried, topicChanged: r.topicChanged })
          .toEqual({ q, message: q, carried: [], topicChanged: true });
      }
    });
  }

  it('also ignores earlier turns when no entity is remembered', () => {
    expect(resolveFollowUp('Behaviour summary', emptyState(), TODAY).topicChanged).toBe(true);
  });
});

describe('real follow-ups still keep the topic', () => {
  it.each([
    'and for class 7?', 'what about last month?', 'for 6B', 'who failed?',
    'how many of them are absent?', 'names please', 'why?', 'same for section B', 'and the girls?', 'in that class who is weak?',
    'aur 7A ka?', '6B ka bhi batao', 'उसका फीस', 'और पिछले महीने?',
  ])('%s', (q) => {
    expect(resolveFollowUp(q, class8(), TODAY).topicChanged).toBe(false);
  });

  it.each(['only the absent ones', 'how many are absent?'])('after an attendance question: %s', (q) => {
    const attendance = after({ message: 'attendance for class 8A', intentId: 'CLASS_ATTENDANCE_PERIOD', params: { className: '8', section: 'A' } });
    expect(resolveFollowUp(q, attendance, TODAY).topicChanged).toBe(false);
  });

  it('a pronoun still attaches the remembered person', () => {
    expect(resolveFollowUp('what is his timetable today?', rahul(), TODAY).message).toContain('Rahul Verma');
    expect(resolveFollowUp('fees?', aarav(), TODAY).topicChanged).toBe(false);
  });

  it('a short answer to our own question is kept', () => {
    expect(resolveFollowUp('Unit Test 1', askedWhichExam(), TODAY).topicChanged).toBe(false);
  });
});
