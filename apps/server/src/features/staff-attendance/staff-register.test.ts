import { describe, it, expect } from 'vitest';
import { registerRow } from './staff-presence';

const days = [
  { date: '2026-12-19', schoolDay: true },  // Sat
  { date: '2026-12-20', schoolDay: false }, // Sun
  { date: '2026-12-21', schoolDay: true },
  { date: '2026-12-22', schoolDay: true },
  { date: '2026-12-23', schoolDay: true },
  { date: '2026-12-24', schoolDay: true },  // today
  { date: '2026-12-25', schoolDay: false }, // holiday, future
];
const rec = (status: 'present' | 'late' | 'half_day' | 'absent', checkIn = true) => ({ status, checkIn: checkIn ? { time: new Date() } : undefined });

describe('registerRow', () => {
  it('marks each day and leaves today and the future open', () => {
    const r = registerRow(days, '2026-12-24', new Map([
      ['2026-12-19', rec('present')],
      ['2026-12-21', rec('late')],
      ['2026-12-22', rec('half_day')],
    ]), new Set(['2026-12-23']), '2026-12-01');
    expect(r.marks).toEqual({
      '2026-12-19': 'P', '2026-12-20': 'OFF', '2026-12-21': 'L', '2026-12-22': 'H',
      '2026-12-23': 'LV', '2026-12-24': '', '2026-12-25': '',
    });
    expect(r.totals).toMatchObject({ present: 1, late: 1, halfDay: 1, leave: 1, absent: 0, workingDays: 4 });
    // (1 + 1 + 0.5) / (4 - 1)
    expect(r.totals.attendancePct).toBe(83.3);
  });

  it('counts a missed past school day as absent, but never leave or a Sunday', () => {
    const r = registerRow(days, '2026-12-24', new Map(), new Set(['2026-12-21']), '2026-12-01');
    expect(r.marks['2026-12-19']).toBe('A');
    expect(r.marks['2026-12-20']).toBe('OFF');
    expect(r.marks['2026-12-21']).toBe('LV');
    expect(r.totals.absent).toBe(3);
    expect(r.totals.attendancePct).toBe(0);
  });

  it('shows a record marked absent on a leave day as leave', () => {
    const r = registerRow(days, '2026-12-24', new Map([['2026-12-22', rec('absent', false)]]), new Set(['2026-12-22']), '2026-12-01');
    expect(r.marks['2026-12-22']).toBe('LV');
  });

  it('counts a punch on a holiday as present', () => {
    const r = registerRow(days, '2026-12-24', new Map([['2026-12-20', rec('present')]]), new Set(), '2026-12-01');
    expect(r.marks['2026-12-20']).toBe('P');
  });

  it('never marks days before tracking began as absent', () => {
    const r = registerRow(days, '2026-12-24', new Map([['2026-12-22', rec('present')]]), new Set(), '2026-12-22');
    expect(r.marks['2026-12-19']).toBe('');
    expect(r.marks['2026-12-21']).toBe('');
    expect(r.marks['2026-12-22']).toBe('P');
    expect(r.marks['2026-12-23']).toBe('A');
    expect(r.totals).toMatchObject({ present: 1, absent: 1, workingDays: 2, attendancePct: 50 });
  });

  it('tracks nothing but punches before the school first used check-in', () => {
    const r = registerRow(days, '2026-12-24', new Map(), new Set());
    expect(Object.values(r.marks).filter(Boolean)).toEqual([]);
    expect(r.totals.attendancePct).toBeNull();
  });
});
