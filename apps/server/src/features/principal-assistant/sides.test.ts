// "Compare 6A and 7A" used to answer for 6A alone, and "girls and boys" for the girls.
import { describe, expect, it, vi } from 'vitest';
vi.mock('./record-answer.data', () => ({ answerRecordQuestion: vi.fn() }));
import { askWhatForSides, writeSides } from './sides-answer.data';
import { readSides, type EarlierSides, type SidesQuestion } from './sides-question';
import type { When } from './nlu/when';

const TODAY = '2026-12-26';
const none: EarlierSides = { sides: null, topic: null, when: null };
const span = (w: When) => (w.kind === 'day' ? w.date.slice(5) : `${w.from.slice(5)}..${w.to.slice(5)}`);
const about = (q: SidesQuestion | null) => q && [
  q.sides.map((s) => `${s.className ?? ''}${s.section ?? ''}${s.gender?.[0] ?? ''}${s.who === 'teachers' ? 'T' : ''}${s.exam ?? ''}` || 'S').join('/'),
  q.topics.map((t) => (t.kind === 'marks' ? `marks:${t.exam ?? ''}:${t.subject ?? ''}` : t.kind === 'pending' ? 'pending' : t.kind === 'record' ? t.topic.subject : t.topic.ask)).join('+'), q.whens.map(span).join(' '),
].join(' ');
const read = (m: string, earlier = none) => about(readSides(m, TODAY, earlier));
const WEEK = '12-20..12-26';

describe('reading two sides', () => {
  it.each([
    ['compare class 6A and class 7A attendance this week', `6A/7A summary ${WEEK}`],
    ['6A vs 7A attendance yesterday', '6A/7A summary 12-25'],
    ['compare 6a and 7a attendance', '6A/7A summary 12-26'],
    ['class 6 and 7 attendance last week', '6/7 summary 12-13..12-19'],
    ['attendance of 6A, 7A and 8A yesterday', '6A/7A/8A summary 12-25'],
    ['compare section A and B of class 6 attendance yesterday', '6A/6B summary 12-25'],
    ['6A and B attendance yesterday', '6A/6B summary 12-25'],
    ['did 6A have better attendance than 7A this week', `6A/7A summary ${WEEK}`],
    ['which class has better attendance this week, 6A or 7A', `6A/7A summary ${WEEK}`],
    ['कक्षा 6A और 7A की उपस्थिति की तुलना करो', '6A/7A summary 12-26'],
    ['इस हफ़्ते कक्षा 6 और कक्षा 7 में किसकी उपस्थिति ज़्यादा है', `6/7 summary ${WEEK}`],
    ['is hafte 6A aur 7A me kiski attendance zyada hai', `6A/7A summary ${WEEK}`],
    ['compare girls and boys attendance yesterday', 'f/m summary 12-25'],
    ['girls vs boys attendance this week', `f/m summary ${WEEK}`],
    ['कल लड़के और लड़कियों की उपस्थिति', 'f/m summary 12-25'],
    ['ladke aur ladkiyon ki attendance is hafte', `f/m summary ${WEEK}`],
    ['boys and girls attendance in class 6A yesterday', '6Af/6Am summary 12-25'],
    ['compare students and teachers attendance yesterday', 'S/T summary 12-25'],
    ['were more girls absent than boys yesterday', 'f/m absent 12-25'],
    ['homework 6A vs 7A this week', `6A/7A homework ${WEEK}`],
    ['fees collected class 6 vs class 7 this month', '6/7 fees 12-01..12-26'],
    ['pending fees 6A vs 7A', '6A/7A pending 12-26'],
    ['कक्षा 6 और कक्षा 7 में किसकी फीस ज़्यादा बाकी है', '6/7 pending 12-26'],
    ['compare 6A and 7A marks', '6A/7A marks:: 12-26'],
    ['compare 6A and 7A maths marks', '6A/7A marks::Maths 12-26'],
    ['girls vs boys results', 'f/m marks:: 12-26'],
    ['6A vs 7A attendance this week vs last week', `6A/7A summary ${WEEK} 12-13..12-19`],
    ['compare 6A and 7A', '6A/7A  12-26'],
    ['compare half yearly vs unit test 1', 'Half Yearly/Unit Test 1 marks:: 12-26'],
    ['half yearly vs unit test 1 for the whole school', 'Half Yearly/Unit Test 1 marks:: 12-26'],
    ['UT1 vs UT2 marks', 'Unit Test 1/Unit Test 2 marks:: 12-26'],
    ['6A maths results unit test 1 vs half yearly', '6AUnit Test 1/6AHalf Yearly marks::Maths 12-26'],
    ['हाफ ईयरली और यूनिट टेस्ट 1 की तुलना करो', 'Half Yearly/Unit Test 1 marks:: 12-26'],
    ['6A और 7A के अंकों की तुलना', '6A/7A marks:: 12-26'],
    ['who was absent in 6A and 7A yesterday', '6A/7A names 12-25'],
  ])('%s', (message, expected) => expect(read(message)).toBe(expected));

  it.each([
    'attendance of class 6A yesterday', 'class 6 to 8 attendance', 'send notice to 6A and 7A parents', 'girls attendance yesterday', '6A timetable and 7A timetable', 'how many girls and boys are in class 6',
    'visitors this week vs last week', 'riya half yearly vs unit test 1 marks', 'upcoming half yearly and unit test 1 dates', 'students and teachers absent today', '6A visitors vs 7A visitors', 'students absent more than 3 days in class 6',
  ])('%s is left to the other paths', (message) => expect(read(message)).toBeNull());

  it('carries on from the answer before', () => {
    const q = readSides('6A vs 7A attendance yesterday', TODAY, none)!;
    const after: EarlierSides = { sides: q, topic: null, when: q.whens[0] };
    expect(read('और पिछले हफ़्ते?', after)).toBe('6A/7A summary 12-13..12-19');
    expect(read('और होमवर्क?', after)).toBe('6A/7A homework 12-25');
    expect(read('नाम?', after)).toBe('6A/7A names 12-25');
    expect(read('how many girls and boys are in class 6', after)).toBeNull();
    expect(read('और 8A?', after)).toBeNull();
    expect(read('compare 6A and 7A', { sides: null, topic: q.topics[0], when: q.whens[0] })).toBe('6A/7A summary 12-25');
  });

  it('every option offered is itself clear', () => {
    for (const m of ['compare 6A and 7A', 'compare girls and boys', 'compare students and teachers']) {
      for (const hindi of [true, false]) for (const o of askWhatForSides(readSides(m, TODAY, none)!, hindi).options) expect(readSides(o, TODAY, none)?.topics, o).toHaveLength(1);
    }
  });
});

describe('writing both sides', () => {
  const { sides } = readSides('compare 6A and 7A', TODAY, none)!;
  const when: When = { kind: 'day', date: '2026-12-25' };
  const write = (a: number | null, b: number | null, hindi = false) => writeSides({ title: { en: 'Attendance', hi: 'उपस्थिति' }, unit: 'percent', figures: [{ value: a }, { value: b }] }, sides, when, TODAY, hindi);
  it('gives each figure and the difference', () => {
    expect(write(80, 94.4)).toBe('Attendance, yesterday (25 December): class 7A is 14.4 percentage points higher than class 6A.\n- Class 6A: 80%\n- Class 7A: 94.4%');
    expect(write(80, 94.4, true)).toContain('कक्षा 6A के मुकाबले कक्षा 7A में 14.4 प्रतिशत अंक ज़्यादा।');
    expect(write(90, 90)).toContain('the same for both');
  });
  it('never counts an empty register as zero', () => expect(write(90, null)).toContain("nothing is recorded for class 7A, so they can't be compared"));
});
