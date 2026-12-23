import { describe, it, expect } from 'vitest';
import { planDueClosure } from './removed-student-dues';

describe('closing a deleted student\'s dues', () => {
  it('cancels unpaid entries, waives the rest of part-paid ones, and leaves settled ones alone', () => {
    const plan = planDueClosure([
      { _id: 'a', status: 'overdue', paidAmount: 0, balance: 1500 },
      { _id: 'b', status: 'pending', paidAmount: 0, balance: 500 },
      { _id: 'c', status: 'partially_paid', paidAmount: 1000, balance: 700, waivedAmount: 100 },
      { _id: 'd', status: 'paid', paidAmount: 2000, balance: 0 },
      { _id: 'e', status: 'waived', paidAmount: 0, balance: 0 },
    ]);
    expect(plan.cancel).toEqual(['a', 'b']);
    expect(plan.cancelledAmount).toBe(2000);
    expect(plan.waive).toEqual([{ id: 'c', waivedAmount: 800, amount: 700 }]);
    expect(plan.waivedAmount).toBe(700);
  });
});
