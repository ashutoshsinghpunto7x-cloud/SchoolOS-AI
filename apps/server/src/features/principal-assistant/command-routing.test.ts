import { parseSubstitutionRequest } from './substitution.intent';
import { describe, expect, it } from 'vitest';
import { matchCommand, matchDeterministicRoute, formatDeterministicData } from './deterministic-router';
import { dateContext, dropUnstatedSection } from './action-params';

describe('plain commands reach their action', () => {
  it.each([
    ['approve purchase request PR-2026-001', 'REVIEW_PURCHASE_REQUEST'],
    ['approve the electricity bill expense', 'REVIEW_EXPENSE'],
    ['approve the change request for Priya Gupta', 'REVIEW_STUDENT_CHANGE_REQUEST'],
    ["reject Rahul Verma's leave", 'REVIEW_LEAVE_REQUEST'],
    ['approve the Linear Equations mock test', 'REVIEW_MOCK_TEST'],
    ['mark Rahul Verma sir absent today', 'MARK_TEACHER_ABSENT'],
    ['mark Aarav Malhotra excused today he is sick', 'MARK_STUDENT_EXCUSED'],
    ['ask Kavita to call pending follow ups today', 'ASSIGN_RECEPTION_TASK'],
    ['schedule a staff meeting tomorrow at 3 pm', 'SCHEDULE_STAFF_MEETING'],
    ['create a PTM on 20 December', 'CREATE_EVENT'],
    ['add a holiday on Friday', 'CREATE_EVENT'],
  ])('%s', (message, id) => {
    expect(matchDeterministicRoute(message, 'principal')).toEqual({ kind: 'action', id });
  });

  it.each(['is Rahul Verma absent today?', 'mark all students absent', 'ask me to call parents', 'pending leave requests'])(
    'does not treat "%s" as a command', (message) => expect(matchCommand(message)).toBeNull(),
  );
});

describe('navigation shortcuts', () => {
  it.each([
    ['open student record edit requests', 'NAV_STUDENT_EDIT_REQUESTS'],
    ['open class teachers', 'NAV_CLASS_TEACHERS'],
    ['open marks and report cards', 'NAV_MARKS'],
    ['open term report cards', 'NAV_TERM_REPORT_CARDS'],
    ['open front office reports', 'NAV_FRONT_OFFICE_REPORTS'],
  ])('%s', (message, id) => expect(matchDeterministicRoute(message, 'principal')?.id).toBe(id));
});

describe('questions that used to ask for a class', () => {
  it.each([
    ['what homework was given today?', 'HOMEWORK_STATUS'],
    ['which teachers have not ticked their plan?', 'PLAN_COMPLIANCE'],
    ['substitute leaderboard', 'SUBSTITUTE_LEADERBOARD'],
    ['who took the most substitute classes', 'SUBSTITUTE_LEADERBOARD'],
  ])('%s', (message, id) => expect(matchDeterministicRoute(message, 'principal')?.id).toBe(id));
});

describe('substitute history is not a cover request', () => {
  it.each(['substitute leaderboard', 'who took the most substitute classes'])('%s', (message) =>
    expect(parseSubstitutionRequest(message)).toBeNull());
  it('still arranges cover when asked', () => expect(parseSubstitutionRequest('arrange substitutes today')).not.toBeNull());
});

describe('replies on a day nobody has marked', () => {
  it.each([
    ['STUDENT_PRESENT_COUNT', { studentsTotal: 0, studentsPresent: 0 }, 'has not been marked yet'],
    ['STUDENT_ABSENT_COUNT', { studentsTotal: 0, studentsAbsent: 0 }, 'has not been marked yet'],
    ['TEACHER_ATTENDANCE', { teachersPresent: 0, teachersAbsent: 8, teachersTotal: 8 }, 'No teacher has checked in yet'],
    ['TEACHER_ABSENT_COUNT', { teachersPresent: 0, teachersAbsent: 8, teachersTotal: 8 }, 'No teacher has checked in yet'],
  ])('%s does not report counts', (intent, data, expected) =>
    expect(formatDeterministicData(intent, data, false)).toContain(expected));
});

describe('action parameters', () => {
  it('gives weekdays for the coming week', () => {
    expect(dateContext('2026-12-04')).toContain('Today is Friday 2026-12-04');
    expect(dateContext('2026-12-04')).toContain('Monday 2026-12-07');
  });

  it('drops a section that was never said, keeps one that was', () => {
    const invented: Record<string, unknown> = { section: 'd' };
    dropUnstatedSection(invented, 'send fee reminders to class 8 defaulters');
    expect(invented.section).toBeUndefined();
    for (const message of ['move class 6A maths', 'period 2 of 8-A', 'class 7 section A']) {
      const said: Record<string, unknown> = { section: 'A' };
      dropUnstatedSection(said, message);
      expect(said.section).toBe('A');
    }
  });
});
