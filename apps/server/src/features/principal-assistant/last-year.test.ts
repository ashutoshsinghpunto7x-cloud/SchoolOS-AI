import { describe, expect, it } from 'vitest';
import { readComparison } from './compare-question';
import { examYear, ofOneYear, saysLastYear, yearName } from './exam-year.data';
import { moveLines, type Entry } from './move-reasons.data';
import { plainExam, writeYearMarks, type YearRow } from './year-marks.data';
import { readSides } from './sides-question';

const TODAY = '2026-12-26';
const none = { record: null, day: null, when: null, against: null };
const ask = (m: string) => readComparison(m, TODAY, none);

describe('this school year against last year', () => {
  it.each(['Is the class average better than last year', 'compare results with last year', 'what was the class average last year', 'marks this year vs last year',
    'क्या औसत अंक पिछले साल से बेहतर हैं', 'is saal ke marks pichle saal se zyada hain kya'])('%s', (m) => {
    const q = ask(m)!;
    expect(q.topics).toEqual([{ kind: 'marks', topic: { className: null, section: null, subject: null, exam: null, name: null } }]);
    expect(q.now).toMatchObject({ from: '2026-04-01', to: TODAY });
    expect(q.before).toMatchObject({ from: '2025-04-01', to: '2026-03-31' });
  });
  it('keeps the class, the subject and the pupil', () => {
    expect(ask('class 6A maths marks this year vs last year')!.topics[0]).toMatchObject({ topic: { className: '6', section: 'A', subject: 'Maths' } });
    expect(ask('Riya marks this year vs last year')!.topics[0]).toMatchObject({ topic: { name: { text: 'Riya' } } });
    expect(ask('zubin marks this year vs last year')!.topics[0]).toMatchObject({ topic: { name: { text: 'zubin' } } });
  });
  it('counts other things up to the same date last year', () => {
    const q = ask('visitors this year vs last year')!;
    expect(q.topics[0].kind).toBe('record');
    expect(q.before).toMatchObject({ from: '2025-04-01', to: '2025-12-26' });
    expect(q.trimmed).toBe(true);
  });
  it('before April the year began the April before', () => {
    expect(readComparison('marks this year vs last year', '2027-02-10', none)!.now).toMatchObject({ from: '2026-04-01', to: '2027-02-10' });
  });
  it('"why lower this month" is set against the month before', () => {
    expect(ask('why is fee collection lower this month')).toMatchObject({ partial: true, now: { label: { en: 'this month' } }, before: { label: { en: 'last month' } } });
    expect(ask('why are visitors less today')!.before).toMatchObject({ kind: 'day', date: '2026-12-25' });
    expect(ask('why are more students absent today')).toBeNull();
    expect(ask('why so many visitors this week')).toBeNull();
    expect(ask('fees kam kyu aayi is mahine')).not.toBeNull();
    expect(ask('इस हफ़्ते विज़िटर कम क्यों हैं')).not.toBeNull();
    expect(ask('इस हफ़्ते इतने विज़िटर क्यों आए')).toBeNull();
  });
  it('reads last year for two classes', () => {
    expect(readSides('6A vs 7A marks last year', TODAY, { sides: null, topic: null, when: null })!.topics[0]).toMatchObject({ kind: 'marks', lastYear: true });
  });
});

const row = (year: 0 | 1, exam: string, subject: string, percentage: number, student = 's'): YearRow => ({ year, exam, subject, room: '6-A', student, percentage });
const about = { title: { en: 'Average marks', hi: 'औसत अंक' }, person: false, className: false, why: false };
const [now, before] = [0, 1].map((b) => ({ kind: 'range' as const, from: `${2026 - b}-04-01`, to: b ? '2026-03-31' : TODAY, label: b ? { en: 'last year', hi: 'पिछले साल' } : { en: 'this year', hi: 'इस साल' } }));

describe('marks of two years', () => {
  it('counts only exams held in both', () => {
    const { text } = writeYearMarks([row(0, 'Half Yearly 2026-27', 'Maths', 60), row(1, 'Half Yearly 2025-26', 'Maths', 50), row(1, 'Annual', 'Maths', 100)], about, now, before, TODAY, false);
    expect(text).toContain('10 percentage points higher');
    expect(text).toContain('Only exams held in both years');
  });
  it('says so when no exam matches, or a year is empty', () => {
    expect(writeYearMarks([row(0, 'Unit Test 1', 'Maths', 60), row(1, 'Annual', 'Maths', 50)], about, now, before, TODAY, false).text).toContain('rough comparison');
    expect(writeYearMarks([row(0, 'Unit Test 1', 'Maths', 60)], about, now, before, TODAY, false).text).toContain('nothing recorded');
  });
  it('strips the year from an exam name, not its number', () => {
    expect(plainExam('Unit Test 1 (2025-26)')).toBe('unit test 1');
  });
  it('keeps one year of a repeated exam', () => {
    const e = (d: string) => ({ startDate: new Date(d) });
    const all = [e('2025-10-06'), e('2026-03-02'), e('2026-10-06')];
    expect(ofOneYear(all, '-04-01')).toEqual([all[2]]);
    expect(ofOneYear(all, '-04-01', 2025)).toEqual([all[0], all[1]]);
    expect(yearName(examYear(all[1], '-04-01')!)).toBe('2025-26');
    expect(saysLastYear('topper of last year')).toBe(true);
    expect(saysLastYear('topper this year')).toBe(false);
  });
});

describe('what is behind a count', () => {
  const v = (day: string, purpose: string): Entry => ({ day, amount: 1, by: [purpose] });
  it('lists what changed, biggest first, and the busiest day', () => {
    expect(moveLines([v('2026-12-25', 'delivery'), v('2026-12-25', 'delivery'), v('2026-12-24', 'other')], [v('2026-12-18', 'other')], [{ en: 'By reason', hi: '' }], false, false))
      .toEqual(['By reason: delivery 2 (was 0).', 'The busiest day was 25 Dec, with 2.']);
  });
  it('has nothing to say about nothing', () => {
    expect(moveLines([], [], [{ en: 'By reason', hi: '' }], false, false)).toEqual([]);
  });
});
