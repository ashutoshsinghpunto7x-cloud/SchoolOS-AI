import { describe, expect, it } from 'vitest';
import { assertNotPublished, assertPublishable, derivePromotionStatus, subjectCombinedPercents } from './term-report-card.service';

describe('term report card publishing rules (R6/R7)', () => {
  it('refuses to publish a card built from marks that have since changed', () => {
    expect(() => assertPublishable({ isStale: true, warnings: [] }, {})).toThrow(/Regenerate/);
  });

  it('needs an explicit go-ahead and a reason to publish a card with items to review', () => {
    const card = { isStale: false, warnings: ['Science: main exam score not yet entered for Final Term'] };
    expect(() => assertPublishable(card, {})).toThrow(/1 item to review/);
    expect(() => assertPublishable(card, { acknowledgeWarnings: true })).toThrow(/reason/);
    expect(() => assertPublishable(card, { acknowledgeWarnings: true, reason: 'Absent for exam, re-test pending' })).not.toThrow();
  });

  it('publishes a clean, up-to-date card without any extra step', () => {
    expect(() => assertPublishable({ isStale: false, warnings: [] }, {})).not.toThrow();
  });

  it('locks a published card until it is reopened', () => {
    expect(() => assertNotPublished({ status: 'published' })).toThrow(/Reopen/);
    expect(() => assertNotPublished({ status: 'draft' })).not.toThrow();
    expect(() => assertNotPublished(null)).not.toThrow();
  });
});

describe('promotion rule (R9)', () => {
  it('uses 33% by default and the template pass mark when set', () => {
    expect(derivePromotionStatus(false, 90)).toBe('pending');
    expect(derivePromotionStatus(true, 33)).toBe('promoted');
    expect(derivePromotionStatus(true, 32.99)).toBe('not_promoted');
    expect(derivePromotionStatus(true, 38, { passPercent: 40 })).toBe('not_promoted');
  });

  it('fails a student below the per-subject minimum even with a passing average', () => {
    const row = (subjectId: string, termTotal: number | undefined, termMaxMarks = 100, evaluationType = 'marks') =>
      ({ subjectId, subjectName: subjectId, evaluationType, termTotal, termMaxMarks }) as never;
    const first = { subjectRows: [row('maths', 20), row('english', 90)] };
    const final = { subjectRows: [row('maths', 30), row('english', 90), row('art', 5, 10, 'grade')] };
    const subjects = subjectCombinedPercents(first, final);
    expect(subjects).toEqual([{ subjectName: 'maths', percent: 25 }, { subjectName: 'english', percent: 90 }]);
    expect(derivePromotionStatus(true, 57.5, { subjectPassPercent: 33 }, subjects)).toBe('not_promoted');
    expect(derivePromotionStatus(true, 57.5, { subjectPassPercent: null }, subjects)).toBe('promoted');
  });
});
