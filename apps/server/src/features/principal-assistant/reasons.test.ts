// "Why is Riya behind?" used to give the figures and no reason.
import { describe, expect, it, vi } from 'vitest';
vi.mock('./record-answer.data', () => ({ answerRecordQuestion: vi.fn() }));
import { missedPapers, pendingMove, subjectGaps, writeReasons, type MarkFact } from './reasons.data';

const f = (side: number, subject: string, percentage: number, missed = false): MarkFact => ({ side, exam: 'HY', subject, percentage, missed });
const name = (i: number) => ['Riya', 'class 6A average'][i];

describe('facts behind a figure', () => {
  it('names the subject the gap comes from', () => {
    expect(subjectGaps([f(0, 'Maths', 50), f(0, 'Science', 70), f(1, 'Maths', 65), f(1, 'Science', 68)], 0, 1, name, false))
      .toEqual(['The biggest gap is in Maths: Riya is 15 points behind.', 'Riya is ahead in Science.']);
    expect(subjectGaps([f(0, 'Maths', 50), f(0, 'Science', 60), f(1, 'Maths', 55), f(1, 'Science', 66)], 0, 1, name, false)[0]).toContain('about the same in every subject');
    expect(subjectGaps([f(0, 'Maths', 50), f(1, 'Maths', 55)], 0, 1, name, false)).toEqual([]);
  });
  it('says when a paper was missed, and never claims a cause', () => {
    expect(missedPapers([f(0, 'Maths', 0, true), f(1, 'Maths', 60)], name, false)).toEqual(['Riya is marked absent in the Maths paper of HY; the missed part counts as 0.']);
    expect(writeReasons(['x'], false)).toContain('not a proven cause');
    expect(writeReasons([], false)).toBeNull();
  });
  it('splits a change in pending fees into what fell due and what was paid', () => {
    // a: 500 of 1,000 paid since. b: settled since. c: fell due since, unpaid. d: fell due and paid since. e: not due yet.
    const row = (id: string, balance: number, due: string) => ({ id, room: '6-A', balance, due });
    const fees = [row('a', 500, '2026-11-10'), row('b', 0, '2026-11-10'), row('c', 700, '2026-12-10'), row('d', 0, '2026-12-10'), row('e', 900, '2027-01-10')];
    const paid = new Map([['a', 500], ['b', 1000], ['d', 700]]);
    const move = pendingMove(fees, (day) => (day === '2026-11-26' ? paid : new Map()), '2026-11-26', '2026-12-26');
    expect(move).toEqual({ fell: 1400, paid: 2200, rooms: [['6-A', -800]] });
  });
});
