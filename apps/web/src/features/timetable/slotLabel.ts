import type { PeriodSlot } from '@schoolos/types';

/** Short tag shown on a non-teaching slot (0 period, lunch, CCA, other breaks). */
export function slotLabel(slot: Pick<PeriodSlot, 'slotType' | 'isBreak'>): string {
  switch (slot.slotType) {
    case 'attendance': return 'Attendance';
    case 'lunch':      return 'Lunch';
    case 'cca':        return 'CCA';
    default:           return 'Break';
  }
}
