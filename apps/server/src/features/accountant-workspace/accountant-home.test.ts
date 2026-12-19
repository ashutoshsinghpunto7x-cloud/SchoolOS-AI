import { describe, expect, it } from 'vitest';
import { classLabel, findDefaulters, foldLines, homeWindow, joinPayments, summarizeMonth } from './accountant-home.util';

const due = (studentId: string, cls: string, section: string, paidAmount: number, balance: number) =>
  ({ studentId, class: cls, section, paidAmount, balance });

describe('homeWindow', () => {
  it('uses the India day even when UTC is still on the previous day', () => {
    const w = homeWindow(new Date('2026-12-16T19:00:00Z')); // 00:30 on 17 Dec in India
    expect(w.today).toBe('2026-12-17');
    expect(w.dayStart.toISOString()).toBe('2026-12-16T18:30:00.000Z');
    expect(w.monthEnd).toBe('2026-12-31');
    expect(w.monthEndAt.toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });
  it('handles a short month', () => {
    expect(homeWindow(new Date('2027-02-10T06:00:00Z')).monthEnd).toBe('2027-02-28');
  });
});

describe('summarizeMonth', () => {
  it('counts a student as paid only when every fee due this month is cleared', () => {
    const r = summarizeMonth([
      due('a', '4', 'B', 4000, 0), due('a', '4', 'B', 0, 600),
      due('b', '4', 'B', 4000, 0),
    ]);
    expect(r.classes[0]).toMatchObject({ total: 2, paid: 1, pendingAmount: 600, unpaidStudentIds: ['a'] });
    expect(r).toMatchObject({ collected: 8000, pending: 600, pendingStudents: 1, percent: 93 });
  });
  it('joins "IX" with "9", orders classes, and drops the section when there is only one', () => {
    const r = summarizeMonth([
      due('a', '10', 'A', 1, 0), due('b', 'IX', 'A', 1, 0), due('c', '9', 'a', 1, 0),
      due('d', '1', 'B', 1, 0), due('e', '1', 'A', 1, 0), due('f', 'LKG', 'A', 1, 0),
    ]);
    expect(r.classes.map((c) => [c.label, c.total])).toEqual([['LKG', 1], ['1A', 1], ['1B', 1], ['9', 2], ['10', 1]]);
  });
  it('is all zeros with no fees', () => {
    expect(summarizeMonth([])).toEqual({ collected: 0, pending: 0, percent: 0, pendingStudents: 0, classes: [] });
  });
});

describe('findDefaulters', () => {
  const row = (studentId: string, month: string, balance = 4000) =>
    ({ studentId, studentName: studentId, class: '7', section: 'A', balance, dueDate: new Date(`${month}-10T00:00:00Z`) });
  it('needs two different months, not two fees in one month', () => {
    const r = findDefaulters([row('a', '2026-11'), row('a', '2026-10'), row('b', '2026-11'), row('b', '2026-11', 500)], new Map());
    expect(r.rows.map((d) => [d.studentId, d.months, d.amount])).toEqual([['a', 2, 8000]]);
  });
  it('counts brothers and sisters on one phone as one family', () => {
    const rows = ['a', 'b', 'c'].flatMap((s) => [row(s, '2026-10'), row(s, '2026-11')]);
    const r = findDefaulters(rows, new Map([['a', '+91 98765 43210'], ['b', '9876543210'], ['c', undefined]]));
    expect(r.families).toBe(2);
    expect(r.rows.find((d) => d.studentId === 'c')?.hasPhone).toBe(false);
  });
});

describe('joinPayments', () => {
  const pay = (_id: string, studentId: string, at: string, paymentMode = 'upi') =>
    ({ _id, studentId, paymentMode, amount: 4000, createdAt: new Date(at) });
  it('joins months paid together but keeps separate visits apart', () => {
    const r = joinPayments([
      pay('4', 's1', '2026-12-17T05:00:00Z'),
      pay('3', 's2', '2026-12-17T04:00:03Z'),
      pay('2', 's2', '2026-12-17T04:00:01Z'),
      pay('1', 's1', '2026-12-17T03:00:00Z'),
    ]);
    expect(r.map((g) => [g.ids, g.amount])).toEqual([[['4'], 4000], [['3', '2'], 8000], [['1'], 4000]]);
  });
});

describe('labels and lines', () => {
  it('formats class labels', () => {
    expect(classLabel('IV', 'b')).toBe('4B');
    expect(classLabel('Nursery', 'A')).toBe('Nursery A');
  });
  it('folds extra invoice lines without losing money', () => {
    const lines = Array.from({ length: 8 }, (_, i) => ({ description: `m${i}`, amount: 100 }));
    const folded = foldLines(lines);
    expect(folded).toHaveLength(5);
    expect(folded.reduce((s, l) => s + l.amount, 0)).toBe(800);
  });
});
