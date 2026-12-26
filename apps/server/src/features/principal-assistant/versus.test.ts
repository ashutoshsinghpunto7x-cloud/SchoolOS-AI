// "Riya vs Aman marks" used to answer for Riya alone.
import { describe, expect, it, vi } from 'vitest';
vi.mock('./record-answer.data', () => ({ answerRecordQuestion: vi.fn() }));
import { askWhatForPeople, writePapers, type Paper } from './versus-answer.data';
import { readVersus, type EarlierVersus } from './versus-question';
import type { When } from './nlu/when';

const TODAY = '2026-12-26';
const none: EarlierVersus = { versus: null, student: null, module: null };
const span = (w: When) => (w.kind === 'day' ? w.date.slice(5) : `${w.from.slice(5)}..${w.to.slice(5)}`);
const read = (m: string, earlier = none) => {
  const q = readVersus(m, TODAY, earlier);
  return q && [
    q.people.map((p) => `${p.group ? 'AVG' : p.name?.text ?? `<${p.known!.name}>`}${p.className ? `/${p.className}${p.section ?? ''}` : ''}`).join(' v '),
    q.topics.map((t) => (t.kind === 'marks' ? `marks:${t.exam ?? ''}:${t.subject ?? ''}` : t.kind === 'attendance' ? t.ask : t.kind)).join('+') || '?', q.assumed ? 'any' : q.whens.map(span).join(' '), ...(q.partial ? ['why'] : []),
  ].join(' | ');
};
const WEEK = '12-20..12-26';

describe('reading one pupil against another', () => {
  it.each([
    ['Riya vs Aman marks', 'Riya v Aman | marks:: | any'],
    ['compare Riya and Aman marks', 'Riya v Aman | marks:: | any'],
    ['compare marks of Riya Singh and Aman Tiwari', 'Riya Singh v Aman Tiwari | marks:: | any'],
    ["Riya's marks vs Aman's", 'Riya v Aman | marks:: | any'],
    ['Riya vs Aman maths marks half yearly', 'Riya v Aman | marks:Half Yearly:Maths | any'],
    ['is Riya better than Aman in maths', 'Riya v Aman | marks::Maths | any'],
    ['who has better marks Riya or Aman', 'Riya v Aman | marks:: | any'],
    ['Riya और Aman के अंकों की तुलना करो', 'Riya v Aman | marks:: | any'],
    ['Riya और Aman में किसके अंक ज़्यादा हैं', 'Riya v Aman | marks:: | any'],
    ['Riya aur Aman me kiske marks zyada hain', 'Riya v Aman | marks:: | any'],
    ['Riya 6A vs Aman 7A marks', 'Riya/6A v Aman/7A | marks:: | any'],
    ['Riya vs Aman attendance this week', `Riya v Aman | came | ${WEEK}`],
    ['Riya vs Aman attendance', 'Riya v Aman | came | any'],
    ['Riya और Aman में किसकी उपस्थिति ज़्यादा है', 'Riya v Aman | came | any'],
    ['was Riya or Aman absent yesterday', 'Riya v Aman | absent | 12-25'],
    ['Riya vs Aman pending fees', 'Riya v Aman | pending | any'],
    ['Riya vs Aman fees', 'Riya v Aman | paid+pending | any'],
    ['Riya vs Aman fees paid this month', 'Riya v Aman | paid | 12-01..12-26'],
    ['Riya, Aman and Sara marks', 'Riya v Aman v Sara | marks:: | any'],
    ['compare Riya and Aman', 'Riya v Aman | ? | any'],
    ['Riya vs Aman', 'Riya v Aman | ? | any'],
    ['who is better Riya or Aman', 'Riya v Aman | ? | any'],
    ['Riya marks vs class average', 'Riya v AVG | marks:: | any'],
    ['compare Riya with class average', 'Riya v AVG | marks:: | any'],
    ['Riya vs class average', 'Riya v AVG | marks:: | any'],
    ['compare Riya with others', 'Riya v AVG | marks:: | any'],
    ['Riya vs the class in maths', 'Riya v AVG | marks::Maths | any'],
    ['is Riya above the class average in maths', 'Riya v AVG | marks::Maths | any'],
    ['is Riya below class average', 'Riya v AVG | marks:: | any'],
    ['Riya half yearly marks vs class average', 'Riya v AVG | marks:Half Yearly: | any'],
    ['Riya attendance vs class average this month', 'Riya v AVG | came | 12-01..12-26'],
    ['Riya pending fees vs class average', 'Riya v AVG | pending | any'],
    ['Riya marks vs class 7A average', 'Riya v AVG/7A | marks:: | any'],
    ['Riya के अंक कक्षा के औसत से कम हैं क्या', 'Riya v AVG | marks:: | any'],
    ['Riya के अंकों की कक्षा के औसत से तुलना करो', 'Riya v AVG | marks:: | any'],
    ['Riya ke marks class average se kam hain kya', 'Riya v AVG | marks:: | any'],
    ['why is Riya behind', 'Riya v AVG | marks:: | any | why'],
    ['why is Riya behind?', 'Riya v AVG | marks:: | any | why'],
    ['Riya पीछे क्यों है', 'Riya v AVG | marks:: | any | why'],
    ['Riya kamzor kyun hai', 'Riya v AVG | marks:: | any | why'],
    ["why are Riya's marks low", 'Riya v AVG | marks:: | any | why'],
    ['why is Riya weak in maths', 'Riya v AVG | marks::Maths | any | why'],
    ['why is Riya attendance low this month', 'Riya v AVG | came | 12-01..12-26 | why'],
    ['why is Riya behind Aman', 'Riya v Aman | marks:: | any | why'],
    ['why is Riya behind Aman in marks', 'Riya v Aman | marks:: | any | why'],
    ['why is Riya behind in half yearly', 'Riya v AVG | marks:Half Yearly: | any | why'],
    ['compare zubin with class average', 'zubin v AVG | marks:: | any'],
    ['why was Riya absent yesterday', 'Riya | absent | 12-25 | why'],
    ['Riya vs Aman homework', 'Riya v Aman | homework | any'],
    ['Riya vs Aman maths homework this week', `Riya v Aman | homework | ${WEEK}`],
    ['Riya और Aman के होमवर्क की तुलना करो', 'Riya v Aman | homework | any'],
    ['Riya homework vs class average', 'Riya v AVG | homework | any'],
    ['Riya homework this week', `Riya | homework | ${WEEK}`],
    ['has Riya done homework', 'Riya | homework | any'],
    ['Riya vs zubin marks', 'Riya v zubin | marks:: | any'],
  ])('%s', (message, expected) => expect(read(message)).toBe(expected));

  it.each([
    'Riya marks', 'compare 6A and 7A marks', 'Riya marks half yearly vs unit test 1', 'Riya attendance this week vs last week', 'send message to Riya and Aman parents', 'phone number of Riya and Aman',
    'why is attendance low this week', 'why are pending fees higher than last month', 'class 6A average marks', 'compare class 6A average with 7A', 'homework of class 6A', 'homework today', 'Sunita madam homework today', 'compare Riya marks with last exam', 'girls vs boys attendance',
  ])('%s is left to the other paths', (message) => expect(read(message)).toBeNull());

  it('carries on', () => {
    const riya = { name: 'Riya Singh', className: '6', section: 'A' };
    const aman = { name: 'Aman Tiwari', className: '7', section: 'A' };
    const about: EarlierVersus = { versus: null, student: riya, module: 'marks' };
    expect(read('compare with Aman', about)).toBe('<Riya Singh> v Aman | marks:: | any');
    expect(read('compare her with Aman', about)).toBe('<Riya Singh> v Aman | marks:: | any');
    expect(read('Aman से तुलना करो', { ...about, module: 'attendance' })).toBe('<Riya Singh> v Aman | came | any');
    expect(read('compare her attendance with Aman', about)).toBe('<Riya Singh> v Aman | came | any');
    const after: EarlierVersus = { versus: { people: [riya, aman], topics: [{ kind: 'attendance', ask: 'came' }], whens: [{ kind: 'day', date: TODAY }] }, student: null, module: null };
    expect(read('and last week?', after)).toBe('<Riya Singh> v <Aman Tiwari> | came | 12-13..12-19');
    expect(read('और अंक?', after)).toMatch(/^<Riya Singh> v <Aman Tiwari> \| marks::/);
    expect(read('and pending fees?', after)).toMatch(/^<Riya Singh> v <Aman Tiwari> \| pending/);
    const marked: EarlierVersus = { ...after, versus: { ...after.versus!, topics: [{ kind: 'marks', exam: null, subject: null }] } };
    expect(read('and attendance?', marked)).toBe('<Riya Singh> v <Aman Tiwari> | came | any');
    expect(read('और फीस?', marked)).toBe('<Riya Singh> v <Aman Tiwari> | paid+pending | any');
    for (const m of ['compare 6A and 7A marks', '6A vs 7A', 'compare 6A and 7A attendance this week', 'girls vs boys marks', 'pending fees this month vs last month', 'half yearly vs unit test 1', 'overall attendance this week', 'attendance today', 'marks of class 6A', 'compare students and teachers attendance this week']) {
      expect(read(m, marked)).toBeNull();
      expect(read(m, after)).toBeNull();
    }
    const said = '<Riya Singh> v <Aman Tiwari> | came | 12-26 | why';
    for (const m of ['why?', 'क्यों?', 'why is Riya behind?', 'why is she behind', 'Riya पीछे क्यों है', 'why so low']) expect(read(m, after)).toBe(said);
    expect(read('why is she behind', about)).toBe('<Riya Singh> v AVG | marks:: | any | why');
    expect(read('why so low?', about)).toBe('<Riya Singh> v AVG | marks:: | any | why');
    expect(read('compare with class average', about)).toBe('<Riya Singh> v AVG | marks:: | any');
    expect(read('vs class average', { ...about, module: 'attendance' })).toBe('<Riya Singh> v AVG | came | any');
    expect(read('why are pending fees higher than last month', after)).toBeNull();
    const average = { ...after, versus: { ...after.versus!, people: [after.versus!.people[0], { group: true, name: '6A', className: '6', section: 'A' }] } };
    expect(read('और Aman?', average)).toBe('Aman v AVG | came | 12-26');
    expect(read('visitors today', after)).toBeNull();
    expect(read('attendance of class 7A', after)).toBeNull();
  });

  it('offers options that can be read back', () => {
    const q = readVersus('compare Riya and Aman', TODAY, none)!;
    for (const hindi of [true, false]) for (const o of askWhatForPeople(q, hindi).options) expect(read(o)).toMatch(/^Riya v Aman \| (?:marks|came|pending)/);
  });
});

describe('writing two pupils', () => {
  const p = (person: number, exam: string, subject: string, percentage: number): Paper => ({ person, exam, subject, percentage });
  const about = { exam: null, subject: null, sameClass: true };
  it('counts only the papers both have', () => {
    const text = writePapers(['Riya (6-A)', 'Aman (6-A)'], [p(0, 'HY', 'Maths', 60), p(0, 'HY', 'Science', 70), p(0, 'HY', 'Hindi', 99), p(1, 'HY', 'Maths', 80), p(1, 'HY', 'Science', 60)], about, TODAY, false);
    expect(text).toContain('Aman (6-A) is 5 percentage points higher than Riya (6-A).');
    expect(text).toContain('- Riya (6-A): 65% (2 papers)');
    expect(text).toContain('- Maths: Riya 60%, Aman 80%');
    expect(text).toContain('Only papers they both have marks for');
    expect(text).not.toContain('99');
  });
  it('says when they cannot be compared', () => {
    expect(writePapers(['Riya', 'Aman'], [p(0, 'HY', 'Maths', 60)], about, TODAY, false)).toContain("nothing is recorded for Aman, so they can't be compared.");
    expect(writePapers(['Riya', 'Aman'], [p(0, 'HY', 'Maths', 60), p(1, 'UT', 'Maths', 60)], about, TODAY, false)).toContain('no exam and subject in common');
    expect(writePapers(['Riya', 'Aman'], [p(0, 'HY', 'Maths', 60), p(1, 'HY', 'Maths', 61)], { ...about, sameClass: false }, TODAY, false)).toContain('different classes');
  });
});
