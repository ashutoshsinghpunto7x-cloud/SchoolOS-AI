import { describe, expect, it } from 'vitest';
import { rediscountTuition } from './fee-structure.service';

const rec = (p: Partial<{ totalAmount: number; fineAmount: number; waivedAmount: number; paidAmount: number; status: 'pending' | 'overdue' | 'partially_paid' }>) => ({
  totalAmount: 2000, fineAmount: 0, waivedAmount: 0, paidAmount: 0, status: 'pending' as const, ...p,
});

describe('rediscountTuition (F1)', () => {
  it('reduces the balance by the discount and keeps the record outstanding', () => {
    expect(rediscountTuition(rec({}), 500)).toEqual({ balance: 1500, status: 'pending' });
    expect(rediscountTuition(rec({ status: 'overdue' }), 500)).toEqual({ balance: 1500, status: 'overdue' });
  });

  it('marks a partly paid record partially paid', () => {
    expect(rediscountTuition(rec({ paidAmount: 1000 }), 500)).toEqual({ balance: 500, status: 'partially_paid' });
  });

  it('marks a fee the discount fully covers "waived", never "paid", when nothing was paid', () => {
    expect(rediscountTuition(rec({}), 2000)).toEqual({ balance: 0, status: 'waived' });
    expect(rediscountTuition(rec({}), 5000)).toEqual({ balance: 0, status: 'waived' });
  });

  it('marks it paid when earlier payments settled the rest', () => {
    expect(rediscountTuition(rec({ paidAmount: 1500 }), 500)).toEqual({ balance: 0, status: 'paid' });
  });

  it('counts the fine and any waiver', () => {
    expect(rediscountTuition(rec({ fineAmount: 100, waivedAmount: 200 }), 500)).toEqual({ balance: 1400, status: 'pending' });
  });
});
