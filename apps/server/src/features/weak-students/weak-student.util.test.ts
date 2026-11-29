import { describe, it, expect } from 'vitest';
import { averagePercentages, buildSuggestions } from './weak-student.util';

const roster = [
  { studentId: 'a', name: 'Aarav' },
  { studentId: 'b', name: 'Bhavya' },
  { studentId: 'c', name: 'Chirag' },
  { studentId: 'd', name: 'Disha' },
];

describe('averagePercentages', () => {
  it('averages usable marks per student', () => {
    const m = averagePercentages([
      { studentId: 'a', percentage: 30 }, { studentId: 'a', percentage: 50 }, { studentId: 'b', percentage: 80 },
    ]);
    expect(m.get('a')).toEqual({ percent: 40, count: 2 });
    expect(m.get('b')).toEqual({ percent: 80, count: 1 });
  });

  it('ignores absent/exempt (na) results and missing percentages', () => {
    const m = averagePercentages([
      { studentId: 'a', percentage: 0, result: 'na' },   // absent recorded as 0 — must not count
      { studentId: 'a', percentage: 60 },
      { studentId: 'b', percentage: undefined },
      { studentId: 'c', percentage: null },
    ]);
    expect(m.get('a')).toEqual({ percent: 60, count: 1 });
    expect(m.has('b')).toBe(false);
    expect(m.has('c')).toBe(false);
  });
});

describe('buildSuggestions', () => {
  const avg = averagePercentages([
    { studentId: 'a', percentage: 25 }, { studentId: 'b', percentage: 39.9 },
    { studentId: 'c', percentage: 40 },  // exactly at cutoff is NOT weak
    // d has no marks at all
  ]);

  it('suggests only students strictly below the cutoff, lowest first', () => {
    const s = buildSuggestions(roster, avg, 40, new Set());
    expect(s.map((x) => x.studentId)).toEqual(['a', 'b']);
  });

  it('never suggests a student with no marks', () => {
    expect(buildSuggestions(roster, avg, 40, new Set()).some((x) => x.studentId === 'd')).toBe(false);
  });

  it('skips students the teacher already reviewed (flagged or dismissed)', () => {
    const s = buildSuggestions(roster, avg, 40, new Set(['a']));
    expect(s.map((x) => x.studentId)).toEqual(['b']);
  });

  it('respects a different cutoff', () => {
    expect(buildSuggestions(roster, avg, 30, new Set()).map((x) => x.studentId)).toEqual(['a']);
  });
});

import { groupWeakByStudent } from './weak-student.util';

describe('groupWeakByStudent', () => {
  const key = (c: string) => ({ V: '5', VI: '6' } as Record<string, string>)[c] ?? c;
  const students = [
    { studentId: 'a', name: 'Aarav', class: '6', section: 'A' },
    { studentId: 'b', name: 'Bhavya', class: 'VI', section: 'A' },   // Roman spelling on the student record
    { studentId: 'c', name: 'Chirag', class: '6', section: 'B' },    // moved to B after being flagged in A
  ];
  const f = (studentId: string, subject: string, section = 'A', cls = '6') => ({ studentId, class: cls, section, subject });

  it('groups a student\'s subjects together and sorts most-subjects first', () => {
    const rows = groupWeakByStudent([f('a', 'Maths'), f('b', 'Maths'), f('b', 'Hindi')], students, key);
    expect(rows.map((r) => r.studentId)).toEqual(['b', 'a']);
    expect(rows[0].subjects.map((s) => s.subject)).toEqual(['Hindi', 'Maths']);
  });

  it('matches Roman and digit class spellings', () => {
    expect(groupWeakByStudent([f('b', 'Maths')], students, key)).toHaveLength(1);
  });

  it('drops flags for students who moved section or are not active', () => {
    expect(groupWeakByStudent([f('c', 'Maths', 'A')], students, key)).toHaveLength(0);
    expect(groupWeakByStudent([f('zzz', 'Maths')], students, key)).toHaveLength(0);
  });

  it('does not list the same subject twice', () => {
    const rows = groupWeakByStudent([f('a', 'Maths'), f('a', 'Maths')], students, key);
    expect(rows[0].subjects).toHaveLength(1);
  });
});
