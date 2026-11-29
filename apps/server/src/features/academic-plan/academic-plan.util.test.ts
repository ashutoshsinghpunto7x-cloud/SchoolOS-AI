import { describe, it, expect } from 'vitest';
import { fillChaptersIntoDays, countPlacedPeriods, validateDeadline } from './academic-plan.util';
import type { ISyllabusChapter } from '../question-bank/chapter.model';

const days = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 11, 1 + i)));
const chapter = (id: string, name: string, estimatedPeriods?: number) =>
  ({ _id: id, chapterName: name, topics: [], estimatedPeriods }) as unknown as ISyllabusChapter;

describe('fillChaptersIntoDays', () => {
  it('fits everything and reports no shortfall when there is room', () => {
    const r = fillChaptersIntoDays(days(10), [chapter('a', 'A', 4), chapter('b', 'B', 4)]);
    expect(r.filled).toHaveLength(8);
    expect(r.shortBy).toBe(0);
  });

  it('reports exactly how many periods it is short by', () => {
    const r = fillChaptersIntoDays(days(5), [chapter('a', 'A', 4), chapter('b', 'B', 4)]);
    expect(r.filled).toHaveLength(5);
    expect(r.shortBy).toBe(3);
  });

  it('counts a chapter with no room at all as fully short', () => {
    const r = fillChaptersIntoDays(days(4), [chapter('a', 'A', 4), chapter('b', 'B', 3)]);
    expect(r.shortBy).toBe(3);
  });

  it('does not re-teach periods already taught (re-flow)', () => {
    const placed = new Map([['a', 3]]);
    const r = fillChaptersIntoDays(days(10), [chapter('a', 'A', 4), chapter('b', 'B', 2)], placed);
    expect(r.filled.filter((f) => f.chapterId === 'a')).toHaveLength(1);
    expect(r.filled.filter((f) => f.chapterId === 'b')).toHaveLength(2);
    // the one remaining period of A is not labelled "Introduction"
    expect(r.filled[0].topicTitle.startsWith('Introduction')).toBe(false);
  });

  it('drops a chapter that is already fully taught', () => {
    const r = fillChaptersIntoDays(days(6), [chapter('a', 'A', 3), chapter('b', 'B', 2)], new Map([['a', 3]]));
    expect(r.filled.every((f) => f.chapterId === 'b')).toBe(true);
    expect(r.shortBy).toBe(0);
  });

  it('shares remaining days among unestimated chapters including what is already placed', () => {
    const r = fillChaptersIntoDays(days(4), [chapter('a', 'A'), chapter('b', 'B')], new Map([['a', 1]]));
    // pool = 4 remaining + 1 placed = 5 -> 2 each; A needs 1 more, B needs 2
    expect(r.filled.filter((f) => f.chapterId === 'a')).toHaveLength(1);
    expect(r.filled.filter((f) => f.chapterId === 'b')).toHaveLength(2);
  });
});

describe('countPlacedPeriods', () => {
  it('counts completed and hand-fixed lessons, but not unfinished ones', () => {
    const placed = countPlacedPeriods([
      { blockType: 'teach', chapterId: 'a', status: 'completed' },
      { blockType: 'teach', chapterId: 'a', status: 'pending', manuallyEdited: true },
      { blockType: 'teach', chapterId: 'a', status: 'partial' },
      { blockType: 'teach', chapterId: 'a', status: 'carried_forward' },
      { blockType: 'teach', chapterId: 'a', status: 'needs_extra_class' },
      { blockType: 'revision', chapterId: 'a', status: 'completed' },
      { blockType: 'teach', status: 'completed' },
    ]);
    expect(placed.get('a')).toBe(2);
    expect(placed.size).toBe(1);
  });
});

describe('validateDeadline', () => {
  it('accepts a future date inside the year', () => {
    expect(validateDeadline('2027-02-10', '2026-12-01', '2027-03-31')).toBeNull();
  });
  it('accepts today', () => {
    expect(validateDeadline('2026-12-01', '2026-12-01', '2027-03-31')).toBeNull();
  });
  it('rejects a past date', () => {
    expect(validateDeadline('2026-11-30', '2026-12-01', '2027-03-31')).toMatch(/past/);
  });
  it('rejects a date after the year ends', () => {
    expect(validateDeadline('2027-04-01', '2026-12-01', '2027-03-31')).toMatch(/after the academic year/);
  });
});
