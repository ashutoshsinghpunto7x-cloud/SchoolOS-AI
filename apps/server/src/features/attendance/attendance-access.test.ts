import { describe, it, expect } from 'vitest';
import { classKey, firstPeriodSlotIds, schoolDayOfWeek } from './attendance-access';

describe('schoolDayOfWeek', () => {
  it('maps calendar days to 1 = Monday … 7 = Sunday without timezone drift', () => {
    expect(schoolDayOfWeek('2026-12-21')).toBe(1); // Monday
    expect(schoolDayOfWeek('2026-12-26')).toBe(6); // Saturday
    expect(schoolDayOfWeek('2026-12-27')).toBe(7); // Sunday
  });
});

describe('classKey', () => {
  it('ignores case and stray spaces', () => {
    expect(classKey(' 6 ', 'a')).toBe(classKey('6', 'A'));
  });
});

describe('firstPeriodSlotIds', () => {
  const slots = [
    { id: 'assembly', orderIndex: 0, slotType: 'break' },
    { id: 'p2', orderIndex: 2, slotType: 'class' },
    { id: 'p1', orderIndex: 1, slotType: 'class' },
    { id: 'lunch', orderIndex: 5, isBreak: true },
  ];

  it('picks the first teaching period by order, skipping breaks', () => {
    expect(firstPeriodSlotIds(slots, 1)).toEqual(['p1']);
  });

  it('puts a dedicated attendance slot first, keeping the first teaching period too', () => {
    expect(firstPeriodSlotIds([...slots, { id: 'att', orderIndex: 0.5, slotType: 'attendance' }], 1)).toEqual(['att', 'p1']);
  });

  it('honours slots that run only on some days', () => {
    const sat = [{ id: 'p1', orderIndex: 1, daysApplicable: [1, 2, 3, 4, 5] }, { id: 'sat1', orderIndex: 1, daysApplicable: [6] }];
    expect(firstPeriodSlotIds(sat, 6)).toEqual(['sat1']);
    expect(firstPeriodSlotIds(sat, 2)).toEqual(['p1']);
  });

  it('returns nothing when a day has no teaching period', () => {
    expect(firstPeriodSlotIds([{ id: 'b', orderIndex: 1, isBreak: true }], 1)).toEqual([]);
  });
});
