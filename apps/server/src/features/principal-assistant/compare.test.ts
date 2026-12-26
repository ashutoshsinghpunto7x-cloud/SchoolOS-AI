// "Compare visitors this week and last week" used to answer with one of the two weeks.
import { describe, expect, it, vi } from 'vitest';
vi.mock('./record-answer.data', () => ({ answerRecordQuestion: vi.fn() }));
import { owedOn } from './pending-fees.data';
import { writeComparison, askWhatToCompare } from './compare-answer.data';
import { readComparison, type CompareQuestion, type EarlierComparison } from './compare-question';
import type { When } from './nlu/when';

const TODAY = '2026-12-26'; // a Saturday
const none: EarlierComparison = { record: null, day: null, when: null, against: null };
const span = (w: When) => (w.kind === 'day' ? w.date.slice(5) : `${w.from.slice(5)}..${w.to.slice(5)}`);
const about = (q: CompareQuestion | null) => q && `${q.topics.map((t) => (t.kind === 'pending' ? `pending${t.topic.className ? `/${t.topic.className}${t.topic.section ?? ''}` : ''}` : t.kind === 'record' ? t.topic.subject : t.kind === 'day' ? `${t.topic.who}/${t.topic.ask}${t.topic.className ? `/${t.topic.className}${t.topic.section ?? ''}` : ''}${t.topic.gender ? `/${t.topic.gender}` : ''}` : 'person')).join('+')} ${span(q.now)} ${span(q.before)}`;
const read = (m: string, earlier = none) => about(readComparison(m, TODAY, earlier));

const WEEKS = '12-20..12-26 12-13..12-19';
const MONTHS = '12-01..12-26 11-01..11-26';

describe('reading a comparison', () => {
  it.each([
    ['compare visitors this week and last week', `visitors ${WEEKS}`],
    ['visitors this week vs last week', `visitors ${WEEKS}`],
    ['compare visitors with last week', `visitors ${WEEKS}`],
    ['compare this week\'s visitors with last week\'s', `visitors ${WEEKS}`],
    ['did more visitors come this week than last week?', `visitors ${WEEKS}`],
    ['visitors week on week', `visitors ${WEEKS}`],
    ['visitors this and last week', `visitors ${WEEKS}`],
    ['इस हफ़्ते और पिछले हफ़्ते के विज़िटर की तुलना करो', `visitors ${WEEKS}`],
    ['इस हफ्ते पिछले हफ्ते से ज्यादा विज़िटर आए क्या', `visitors ${WEEKS}`],
    ['पिछले हफ़्ते के मुकाबले विज़िटर कितने आए', `visitors ${WEEKS}`],
    ['is hafte aur pichle hafte ke visitors compare karo', `visitors ${WEEKS}`],
    ['attendance this week vs last week', `students/summary ${WEEKS}`],
    ['इस हफ़्ते की उपस्थिति पिछले हफ़्ते से बेहतर है?', `students/summary ${WEEKS}`],
    ['is hafte attendance pichle hafte se kam hai kya', `students/summary ${WEEKS}`],
    ['were more students absent this week than last week', `students/absent ${WEEKS}`],
    ['teacher attendance this week compared to last week', `teachers/summary ${WEEKS}`],
    ['class 6A attendance this week vs last week', `students/summary/6A ${WEEKS}`],
    ['girls attendance this week vs last week', `students/summary/female ${WEEKS}`],
    ['fees this month vs last month', `students/fees ${MONTHS}`],
    ['compare fees with last month', `students/fees ${MONTHS}`],
    ['इस महीने की फीस पिछले महीने से ज़्यादा आई क्या', `students/fees ${MONTHS}`],
    ['fee collection this week vs last week', `students/fees ${WEEKS}`],
    ['is mahine ka kharcha pichle mahine se zyada hai?', `expenses ${MONTHS}`],
    ['expenses november vs october', 'expenses 11-01..11-30 10-01..10-31'],
    ['compare homework yesterday and today', 'homework 12-26 12-25'],
    ['visitors on monday vs tuesday', 'visitors 12-22 12-21'],
    ['visitors last week vs the week before', 'visitors 12-13..12-19 12-06..12-12'],
    ['enquiries this week vs last week', `enquiries ${WEEKS}`],
    ['compare attendance and fees this week and last week', `students/summary+students/fees ${WEEKS}`],
    ['is attendance improving', `students/summary ${WEEKS}`],
    ['leave this week vs last week', `leave ${WEEKS}`],
    ['why is attendance lower this week than last week', `students/summary ${WEEKS}`],
    ['पिछले महीने कितनी फीस बाकी थी', 'pending 12-26 11-01..11-30'],
    ['pending fees last month', 'pending 12-26 11-01..11-30'],
    ['pending fees as on 30 november', 'pending 12-26 11-30'],
    ['how much fees was pending in november', 'pending 12-26 11-01..11-30'],
    ['pending fees this month vs last month', `pending ${MONTHS}`],
    ['compare pending fees with last month', `pending ${MONTHS}`],
    ['fee dues this month vs last month', `pending ${MONTHS}`],
    ['fee defaulters this month vs last month', `pending ${MONTHS}`],
    ['outstanding fees this week vs last week', `pending ${WEEKS}`],
    ['पिछले महीने के मुकाबले कितनी फीस बाकी है', `pending ${MONTHS}`],
    ['इस महीने की बकाया फीस पिछले महीने से ज़्यादा है क्या', `pending ${MONTHS}`],
    ['is mahine pichle mahine se zyada fees baaki hai kya', `pending ${MONTHS}`],
    ['class 6A pending fees this month vs last month', `pending/6A ${MONTHS}`],
    ['fees collected and pending this month vs last month', `students/fees+pending ${MONTHS}`],
    ['compare this week with last week', ` ${WEEKS}`],
    ['compare Riya attendance this week with last week', `person ${WEEKS}`],
  ])('%s', (message, expected) => expect(read(message)?.replace('both/', 'students/')).toBe(expected));

  it.each([
    'visitors last week', 'attendance this week', 'pending fees', 'pending fees this month', 'नवंबर की फीस किसकी बाकी है', 'november fees pending', 'pending leave requests last week', 'fees pending since last month', 'attendance from 1 december to 10 december', 'visitors yesterday', 'pichle hafte se attendance kaisi hai',
    'compare class 6A and class 7A attendance this week', 'compare girls and boys attendance yesterday', 'compare half yearly vs unit test 1', 'Riya pending fees this month vs last month',
'students absent more than 3 days this week', 'may I see visitors today', 'homework given yesterday due today'
  ])('%s is left to the other paths', (message) => expect(read(message)).toBeNull());

  it('carries on from the answer before', () => {
    const q = readComparison('visitors this week vs last week', TODAY, none)!;
    const topic = q.topics[0].kind === 'record' ? q.topics[0].topic : null;
    const after: EarlierComparison = { record: topic, day: null, when: q.now, against: q.before };
    expect(read('और फीस?', after)).toBe(`both/fees ${WEEKS}`);
    expect(read('और टीचरों की?', after)).toBe(`teachers/summary ${WEEKS}`);
    expect(read('and homework?', after)).toBe(`homework ${WEEKS}`);
    expect(read('compare with last week', { ...after, against: null })).toBe(`visitors ${WEEKS}`);
    expect(read('पिछले हफ़्ते से तुलना करो', { ...after, against: null })).toBe(`visitors ${WEEKS}`);
    expect(read('compare karo', { ...after, against: null })).toBe(`visitors ${WEEKS}`);
    expect(read('नाम?', after)).toBeNull();
  });

  it('carries on from pending fees', () => {
    const asked: EarlierComparison = { ...none, pending: { className: null, section: null }, when: { kind: 'day', date: TODAY } };
    expect(read('compare with last month', asked)).toBe(`pending ${MONTHS}`);
    expect(read('पिछले महीने से तुलना करो', asked)).toBe(`pending ${MONTHS}`);
  });

  it('every option offered is itself a clear comparison', () => {
    const q = readComparison('compare this week with last week', TODAY, none)!;
    for (const hindi of [true, false]) for (const o of askWhatToCompare(q, hindi).options) expect(read(o), o).toMatch(new RegExp(`^\\S+ ${WEEKS.replace(/\./g, '\\.')}$`));
  });
});

describe('fees unpaid on a day', () => {
  const fee = (id: string, balance: number, due: string) => ({ id, studentId: id[0], balance, dueDate: new Date(due) });
  // a: ₹500 of ₹1,000 paid in December. b: settled in December. c: due only in December. d: due in January.
  const fees = [fee('a', 500, '2026-11-10'), fee('b', 0, '2026-11-10'), fee('c', 700, '2026-12-10'), fee('d', 900, '2027-01-10')];
  const since = new Map([['a', 500], ['b', 1000]]);
  it('puts back what was paid later and leaves out what was not yet due', () => {
    expect(owedOn(fees, since, new Date('2026-11-26'))).toEqual({ amount: 2000, students: 2, fees: 2 });
    expect(owedOn(fees, new Map(), new Date('2026-12-26'))).toEqual({ amount: 1200, students: 2, fees: 2 });
  });
});

describe('writing it', () => {
  const now: When = { kind: 'range', from: '2026-12-20', to: TODAY, label: { en: 'this week', hi: 'इस हफ़्ते' } };
  const before: When = { kind: 'range', from: '2026-12-13', to: '2026-12-19', label: { en: 'last week', hi: 'पिछले हफ़्ते' } };
  const m = { title: { en: 'Visitors', hi: 'विज़िटर' }, unit: 'count' as const };
  const write = (a: number | null, b: number | null, unit: 'count' | 'percent' | 'money' = 'count', first: When = now, hindi = false) => writeComparison({ ...m, unit }, { value: a, when: first }, { value: b, when: before }, TODAY, hindi);

  it('gives both figures and the difference', () => {
    expect(write(42, 35)).toBe('Visitors: 7 more this week than last week (20%).\n- This week (20 Dec – 26 Dec): 42\n- Last week (13 Dec – 19 Dec): 35');
    expect(write(35, 42, 'count', now, true)).toContain('विज़िटर: पिछले हफ़्ते के मुकाबले इस हफ़्ते 7 कम (17%)।');
    expect(write(91.5, 90, 'percent')).toContain('1.5 percentage points higher this week than last week.');
    expect(write(5, 5)).toContain('the same both times');
    expect(write(5, 0)).toContain('5 more this week than last week.');
  });
  it('never counts an empty record as zero', () => {
    expect(write(90, null, 'percent')).toContain("nothing is recorded for last week, so the two can't be compared");
  });
  it('sets one day against a week by the daily average', () => {
    expect(write(5, 35, 'count', { kind: 'day', date: TODAY })).toContain('the same both times a day on average');
  });
});
