// One pupil's fees or marks used to come back for one period or one exam only.
import { describe, expect, it, vi } from 'vitest';
vi.mock('./record-answer.data', () => ({ answerRecordQuestion: vi.fn() }));
import { readPupilComparison, type EarlierPupil } from './student-compare';
import { writeMarks } from './student-compare.data';
import type { When } from './nlu/when';

const TODAY = '2026-12-26';
const none: EarlierPupil = { student: null, module: null, ask: null };
const span = (w: When) => (w.kind === 'day' ? w.date.slice(5) : `${w.from.slice(5)}..${w.to.slice(5)}`);
const read = (m: string, earlier = none) => {
  const q = readPupilComparison(m, TODAY, earlier);
  if (!q) return null;
  const { ask } = q;
  const who = `${q.name?.text ?? `<${q.known!.name}>`}${q.className ? `/${q.className}${q.section ?? ''}` : ''}`;
  return ask.kind === 'marks' ? `${who} ${ask.exams?.join(' v ') ?? 'latest'}${ask.subject ? ` ${ask.subject}` : ''}`
    : `${who} ${[ask.paid && 'paid', ask.pending && 'pending'].filter(Boolean).join('+')} ${span(ask.now)} ${span(ask.before)}`;
};
const MONTHS = '12-01..12-26 11-01..11-26';

describe('reading one pupil\'s two sides', () => {
  it.each([
    ['Riya pending fees this month vs last month', `Riya pending ${MONTHS}`],
    ["Riya Singh's pending fees this month vs last month", `Riya Singh pending ${MONTHS}`],
    ['compare Riya pending fees with last month', `Riya pending ${MONTHS}`],
    ['Riya ki baaki fees pichle mahine se zyada hai kya', `Riya pending ${MONTHS}`],
    ['पिछले महीने के मुकाबले Riya की कितनी फीस बाकी है', `Riya pending ${MONTHS}`],
    ['Riya pending fees last month', 'Riya pending 12-26 11-01..11-30'],
    ['Riya fees this month vs last month', `Riya paid+pending ${MONTHS}`],
    ['Riya fees paid this month vs last month', `Riya paid ${MONTHS}`],
    ['Riya class 6A pending fees this month vs last month', `Riya/6A pending ${MONTHS}`],
    ['Riya half yearly vs unit test 1 marks', 'Riya Half Yearly v Unit Test 1'],
    ['compare Riya marks in unit test 1 and half yearly', 'Riya Unit Test 1 v Half Yearly'],
    ["Riya's maths marks unit test 1 vs half yearly", 'Riya Unit Test 1 v Half Yearly Maths'],
    ['Riya के हाफ ईयरली और यूनिट टेस्ट 1 के अंकों की तुलना करो', 'Riya Half Yearly v Unit Test 1'],
    ['Riya 6A UT1 vs UT2 marks', 'Riya/6A Unit Test 1 v Unit Test 2'],
    ['Riya unit test 1 and 2 marks', 'Riya Unit Test 1 v Unit Test 2'],
    ['compare Riya marks with last exam', 'Riya latest'],
    ['compare Riya last two exams', 'Riya latest'],
    ['why did Riya marks drop from half yearly to unit test 1', 'Riya Half Yearly v Unit Test 1'],
    ['zubin pending fees this month vs last month', `zubin pending ${MONTHS}`],
    ['has Riya improved since last exam', 'Riya latest'],
    ['why did Riya drop in half yearly', 'Riya latest'],
    ['Riya ke marks kyun gire', 'Riya latest'],
    ["why did Riya's marks change from unit test 1 to half yearly", 'Riya Unit Test 1 v Half Yearly'],
  ])('%s', (message, expected) => expect(read(message)).toBe(expected));

  it.each([
    'overall pending fees this month vs last month', 'total school pending fees this month vs last month', 'kitni fees baaki hai pichle mahine ke muqable', 'fees collected this week compared to last week', 'half yearly aur unit test 1 ke marks ki tulna karo', 'compare results of half yearly and unit test 1 for the school',
    'why are pending fees higher than last month', 'is mahine pichle mahine se zyada fees baaki hai kya', 'fee collection november vs october', 'show pending fees this week vs last week please',
    'Riya pending fees', 'Riya marks', 'Riya half yearly marks', 'pending fees this month vs last month', 'half yearly vs unit test 1', 'Riya attendance this week vs last week',
    'Riya vs Aman marks', 'compare 6A and 7A marks', 'compare fees with last month', 'Riya marks in last exam', 'Sunita madam attendance this month vs last month',
  ])('%s is left to the other paths', (message) => expect(read(message)).toBeNull());

  it('carries on from an answer about the pupil', () => {
    const riya = { name: 'Riya Singh', className: '6', section: 'A' };
    const fees: EarlierPupil = { student: riya, module: 'fees', ask: null };
    const marks: EarlierPupil = { student: riya, module: 'marks', ask: null };
    expect(read('compare with last month', fees)).toBe(`<Riya Singh> paid+pending ${MONTHS}`);
    expect(read('पिछले महीने से तुलना करो', fees)).toBe(`<Riya Singh> paid+pending ${MONTHS}`);
    expect(read('her pending fees this month vs last month', marks)).toBe(`<Riya Singh> pending ${MONTHS}`);
    expect(read('half yearly vs unit test 1', marks)).toBe('<Riya Singh> Half Yearly v Unit Test 1');
    expect(read('uske half yearly aur unit test 1 ke marks', fees)).toBe('<Riya Singh> Half Yearly v Unit Test 1');
    expect(read('class 6A half yearly vs unit test 1', marks)).toBeNull();
    for (const m of ['overall pending fees this month vs last month', 'pending fees this month vs last month', 'fees collected this month vs last month', 'पिछले महीने के मुकाबले कितनी फीस बाकी है', 'half yearly vs unit test 1 for the whole school']) {
      expect(read(m, fees)).toBeNull();
      expect(read(m, marks)).toBeNull();
    }
    expect(read('visitors this week vs last week', fees)).toBeNull();
    const after: EarlierPupil = { ...marks, ask: { kind: 'marks', exams: ['Half Yearly', 'Unit Test 1'], subject: null } };
    expect(read('और Aman?', after)).toBe('Aman Half Yearly v Unit Test 1');
    expect(read('and Aman', after)).toBe('Aman Half Yearly v Unit Test 1');
  });
});

describe('writing two exams', () => {
  const title = { en: 'Riya, average marks', hi: 'Riya के औसत अंक' };
  const m = (exam: string, subject: string, percentage: number) => ({ exam, subject, percentage });
  it('averages only the subjects marked in both', () => {
    const text = writeMarks(title, ['UT', 'HY'], [m('UT', 'Maths', 50), m('UT', 'Science', 60), m('HY', 'Maths', 60), m('HY', 'Science', 70), m('HY', 'Hindi', 95)], TODAY, false);
    expect(text).toContain('HY is 10 percentage points higher than UT.');
    expect(text).toContain('- UT: 55% (2 subjects)');
    expect(text).toContain('- HY: 65% (2 subjects)');
    expect(text).toContain('- Maths: 50% in UT, 60% in HY');
    expect(text).toContain('left out of the averages: Hindi (HY, 95%).');
  });
  it('says when one exam has no marks, or no subject is shared', () => {
    expect(writeMarks(title, ['UT', 'HY'], [m('UT', 'Maths', 50)], TODAY, false)).toContain("nothing is recorded for HY, so they can't be compared.");
    expect(writeMarks(title, ['UT', 'HY'], [m('UT', 'Maths', 50), m('HY', 'Hindi', 60)], TODAY, false)).toContain('no subject in common');
  });
});
