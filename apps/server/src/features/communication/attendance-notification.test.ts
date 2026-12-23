import { describe, expect, it } from 'vitest';
import { planAbsentSync } from './attendance-notification.service';

type Told = 'ATTENDANCE_ABSENT' | 'ATTENDANCE_CORRECTION';
const told = (entries: Array<[string, Told]>) => new Map<string, Told>(entries);

describe('planAbsentSync (A1/A2)', () => {
  it('alerts every absent child on the first save', () => {
    const r = planAbsentSync([{ studentId: 'a', status: 'absent' }, { studentId: 'b', status: 'present' }], told([]));
    expect(r).toEqual({ newAbsent: ['a'], corrected: [] });
  });

  it('a second save alerts only the newly absent child, not the parents already told', () => {
    const r = planAbsentSync(
      [{ studentId: 'a', status: 'absent' }, { studentId: 'c', status: 'absent' }],
      told([['a', 'ATTENDANCE_ABSENT']]),
    );
    expect(r).toEqual({ newAbsent: ['c'], corrected: [] });
  });

  it('apologises once to the parent of a child wrongly marked absent', () => {
    const r = planAbsentSync([{ studentId: 'a', status: 'present' }], told([['a', 'ATTENDANCE_ABSENT']]));
    expect(r).toEqual({ newAbsent: [], corrected: ['a'] });
    // after the apology went out, nothing more is sent
    expect(planAbsentSync([{ studentId: 'a', status: 'present' }], told([['a', 'ATTENDANCE_CORRECTION']])))
      .toEqual({ newAbsent: [], corrected: [] });
  });

  it('treats late and half-day as present for the correction', () => {
    const r = planAbsentSync(
      [{ studentId: 'a', status: 'late' }, { studentId: 'b', status: 'half_day' }],
      told([['a', 'ATTENDANCE_ABSENT'], ['b', 'ATTENDANCE_ABSENT']]),
    );
    expect(r.corrected).toEqual(['a', 'b']);
  });

  it('alerts again when a corrected child is marked absent after all', () => {
    const r = planAbsentSync([{ studentId: 'a', status: 'absent' }], told([['a', 'ATTENDANCE_CORRECTION']]));
    expect(r).toEqual({ newAbsent: ['a'], corrected: [] });
  });
});
