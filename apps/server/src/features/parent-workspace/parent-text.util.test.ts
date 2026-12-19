import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { academicYearStart, feeLabel, isOpenHomework, splitAmount } from './parent-text.util';
import { isValidSignature } from './parent-payment.service';

describe('fee labels', () => {
  it('names a monthly fee in both languages', () => {
    expect(feeLabel({ feeHead: 'tuition', month: 'November' })).toEqual({ hi: 'नवंबर की फ़ीस', en: 'November fee' });
    expect(feeLabel({ feeHead: 'transport' })).toEqual({ hi: 'बस फ़ीस', en: 'Bus fee' });
  });

  it('uses the office wording for other fees', () => {
    expect(feeLabel({ feeHead: 'miscellaneous', customHead: 'Picnic' }, () => 'पिकनिक')).toEqual({ hi: 'पिकनिक', en: 'Picnic' });
  });
});

describe('splitting a payment over fees', () => {
  const fees = [
    { _id: 'dec', studentId: 'a', balance: 4000, dueDate: '2026-12-10' },
    { _id: 'nov', studentId: 'b', balance: 4000.5, dueDate: '2026-11-10' },
  ];

  it('covers the oldest due first', () => {
    expect(splitAmount(5000, fees)).toEqual([
      { feeRecordId: 'nov', studentId: 'b', amount: 4000.5 },
      { feeRecordId: 'dec', studentId: 'a', amount: 999.5 },
    ]);
  });

  it('never puts more on a fee than it owes', () => {
    expect(splitAmount(8000.5, fees).map((s) => s.amount)).toEqual([4000.5, 4000]);
  });
});

describe('payment signature', () => {
  const sign = crypto.createHmac('sha256', 'secret').update('order_1|pay_1').digest('hex');
  it('accepts only the signature made with the school key', () => {
    expect(isValidSignature('order_1', 'pay_1', sign, 'secret')).toBe(true);
    expect(isValidSignature('order_1', 'pay_2', sign, 'secret')).toBe(false);
    expect(isValidSignature('order_1', 'pay_1', 'short', 'secret')).toBe(false);
  });
});

describe('dates', () => {
  it('starts the academic year on 1 April', () => {
    expect(academicYearStart('2027-03-31')).toBe('2026-04-01');
    expect(academicYearStart('2026-04-01')).toBe('2026-04-01');
  });

  it('keeps homework open through its due date', () => {
    const createdAt = '2026-12-01T05:00:00Z';
    expect(isOpenHomework({ dueDate: '2026-12-19', createdAt }, '2026-12-19')).toBe(true);
    expect(isOpenHomework({ dueDate: '2026-12-18', createdAt }, '2026-12-19')).toBe(false);
    expect(isOpenHomework({ createdAt }, '2026-12-19')).toBe(false);
    expect(isOpenHomework({ createdAt }, '2026-12-05')).toBe(true);
  });
});
