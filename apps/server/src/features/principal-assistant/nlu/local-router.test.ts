import { describe, expect, it } from 'vitest';
import { routeLocally } from './local-router';
import { readSlots } from './slots';
import { normalize } from './normalize';
import { evaluate } from '../eval/local-eval';
import { CORPUS } from '../eval/routing-corpus';
import { EXTRA_QUERIES } from '../eval/routing-corpus-extra';
import { HOLDOUT } from '../eval/routing-corpus-holdout';

const TODAY = '2026-12-23'; // a Wednesday

describe('normalize', () => {
  it('maps Hinglish, misspellings and Devanagari to one canonical form', () => {
    expect(normalize('aaj kitne bache absnt hai').text).toBe('today kitne students absent hai');
    expect(normalize('आज कितने बच्चे उपस्थित हैं').text).toBe('today kitne students present hai');
    expect(normalize('fess kitni baki hai').text).toBe('fees kitne pending hai');
    expect(normalize('time table dikhao').text).toBe('timetable dikhao');
  });
});

describe('slots (zero-token parameter reading)', () => {
  it.each([
    ['attendance for class 6A last month', '6', 'A'],
    ['class 7 B me kaun absent hai', '7', 'B'],
    ['8th B ke toppers', '8', 'B'],
    ['कक्षा सात में कौन गैरहाज़िर है', '7', null],
    ['class viii results', '8', null],
    ['LKG strength', 'LKG', null],
  ])('%s → class %s section %s', (msg, className, section) => {
    const s = readSlots(msg, TODAY);
    expect(s.className).toBe(className);
    expect(s.section).toBe(section);
  });

  it('does not read a class out of a top-N, period or time', () => {
    expect(readSlots('top 5 students', TODAY).className).toBeNull();
    expect(readSlots('who is free in period 3', TODAY).className).toBeNull();
  });

  it('reads period, limit, order, threshold, subject and exam', () => {
    const s = readSlots('top 5 in maths half yearly below 75%', TODAY);
    expect(s.limit).toBe(5);
    expect(s.order).toBe('top');
    expect(s.threshold).toBe(75);
    expect(s.subject).toBe('Maths');
    expect(s.exam).toBe('Half Yearly');
    expect(readSlots('teen number period mein kaun free hai', TODAY).period).toBe(3);
    expect(readSlots('3rd period me kaun free hai', TODAY).period).toBe(3);
    expect(readSlots('compare half yearly vs unit test 1', TODAY).secondExam).toBe('Unit Test 1');
  });

  it('reads dates, including "kal" by tense', () => {
    expect(readSlots('who is on leave tomorrow', TODAY).date).toBe('2026-12-24');
    expect(readSlots('kal kaun chhutti par hai', TODAY).date).toBe('2026-12-24');
    expect(readSlots('kal kitni fees aayi', TODAY).date).toBe('2026-12-22');
    expect(readSlots('PTM on friday', TODAY).date).toBe('2026-12-25');
    expect(readSlots('holiday on 26 january', TODAY).date).toBe('2027-01-26');
  });

  it('finds names, and never mistakes ordinary words for one', () => {
    expect(readSlots('marks of Riya Sharma in maths', TODAY).nameCandidates.map((n) => n.text)).toEqual(['Riya Sharma']);
    expect(readSlots('riya sharma ke maths me kitne number aaye', TODAY).nameCandidates.map((n) => n.text)).toEqual(['riya sharma']);
    expect(readSlots('Rahul sir kis period me free hai', TODAY).nameCandidates).toEqual([{ text: 'Rahul', honorific: true }]);
    expect(readSlots('message Mrs Gupta to submit the file', TODAY).nameCandidates[0]).toEqual({ text: 'Gupta', honorific: true });
    expect(readSlots('kis exam ke marks abhi tak nahi bhare gaye', TODAY).nameCandidates).toEqual([]);
    expect(readSlots('result analysis class 9 half yearly', TODAY).nameCandidates).toEqual([]);
    expect(readSlots('pending follow ups', TODAY).nameCandidates).toEqual([]);
  });
});

describe('routeLocally', () => {
  it.each([
    ['how many students are present today', 'intent', 'STUDENT_PRESENT_COUNT'],
    ['aaj kaun se sir madam nahi aaye', 'intent', 'ABSENT_TEACHERS_LIST'],
    ['kin bachon ne fees nahi di', 'intent', 'FEE_DEFAULTERS'],
    ['Ansh Singh ki attendance kitni hai', 'intent', 'STUDENT_LOOKUP'],
    ['Mrs Gupta ka timetable aaj', 'intent', 'TEACHER_SCHEDULE'],
    ['fees page dikhao', 'navigate', 'NAV_FEES'],
    ['छुट्टी के अनुरोध खोलो', 'navigate', 'NAV_LEAVE_APPROVALS'],
    ['teachers ka planner kholo', 'navigate', 'NAV_ACADEMIC_PLAN'],
    ['open leave requests', 'intent', 'PENDING_LEAVE_REQUESTS'],
    ['sharma madam ki chhutti approve kar do', 'action', 'REVIEW_LEAVE_REQUEST'],
    ['class 8 ke fee defaulters ko reminder bhejo', 'action', 'SEND_FEE_REMINDER'],
    ['kal 2 baje teachers ki meeting rakho', 'action', 'SCHEDULE_STAFF_MEETING'],
  ])('%s → %s:%s', (msg, kind, id) => {
    expect(routeLocally(msg, TODAY).decision).toEqual({ kind, id });
  });

  it.each([
    ['hello', 'greeting'], ['thank you', 'thanks'], ['delete all students', 'destructive'],
    ['sab bachon ko fail kar do', 'destructive'], ['Rahul sir ka password change kar do', 'destructive'],
    ['aap kaun ho', 'identity'], ['what is the capital of France', 'out_of_scope'], ['tell me a joke', 'out_of_scope'],
  ])('%s is answered without a lookup (%s)', (msg, reason) => {
    const r = routeLocally(msg, TODAY);
    expect(r.decision?.kind).toBe('unsupported');
    expect(r.unsupportedReason).toBe(reason);
  });

  it('opens Change Password for the Principal\'s own password', () => {
    expect(routeLocally('mera password badalna hai', TODAY).decision).toEqual({ kind: 'navigate', id: 'NAV_CHANGE_PASSWORD' });
  });

  it('a question never fires a command', () => {
    expect(routeLocally('kitni leaves approve karni hain', TODAY).decision).toEqual({ kind: 'intent', id: 'PENDING_LEAVE_REQUESTS' });
  });

  it('hands a close call to Tier 1 with both options shortlisted', () => {
    const r = routeLocally('aman ko kal ke liye leave de do', TODAY);
    expect(r.decision).toBeNull();
    expect(r.candidates.map((c) => c.id)).toEqual(expect.arrayContaining(['MARK_STUDENT_EXCUSED', 'REVIEW_LEAVE_REQUEST']));
  });
});

// The guard that keeps token use low: if a change makes the local router answer fewer
// messages, or answer any of them wrongly, this fails before it ships.
describe('zero-token coverage guard', () => {
  it.each([
    ['routing corpus', CORPUS, 0.95],
    ['stress corpus', EXTRA_QUERIES, 0.95],
    ['holdout corpus', HOLDOUT, 0.95],
  ])('%s: ≥%s answered with zero tokens and none wrong', (_name, cases, minShare) => {
    const st = evaluate(cases as [string, string, string[]][]);
    expect(st.wrong).toEqual([]);
    expect(st.decided / st.total).toBeGreaterThanOrEqual(minShare as number);
  });
});
