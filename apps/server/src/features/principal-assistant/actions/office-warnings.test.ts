import { describe, expect, it } from 'vitest';
import { callParentsBroadcastAction, markTeacherAbsentAction, sendWhatsAppBroadcastAction } from './office.actions';

const warningsOf = <P, D>(
  action: { paramsSchema: { parse: (v: unknown) => P }; describePreview: (d: D, p: P) => { warnings?: string[] } },
  data: D,
  params: unknown,
) => action.describePreview(data, action.paramsSchema.parse(params)).warnings ?? [];

describe('parent broadcast previews', () => {
  it('warns how many phones Confirm will message', () => {
    const w = warningsOf(sendWhatsAppBroadcastAction, { recipients: 101 }, { message: 'School closed tomorrow' });
    expect(w).toEqual(['Pressing Confirm sends a WhatsApp message to 101 parent phones right away. It cannot be undone.']);
  });

  it('warns how many phones Confirm will call', () => {
    const w = warningsOf(callParentsBroadcastAction, { recipients: 1 }, {});
    expect(w).toEqual(['Pressing Confirm starts automated calls to 1 parent phone right away. It cannot be undone.']);
  });

  it('does not promise a send when nobody would receive it', () => {
    const w = warningsOf(sendWhatsAppBroadcastAction, { recipients: 0 }, { message: 'Hello' });
    expect(w).toEqual(['No parent phone numbers were found for this audience.']);
  });
});

describe('mark teacher absent preview', () => {
  const choice = { one: { fullName: 'Rahul Verma', employeeId: 'EMP-1' } };
  const params = { teacherName: 'Rahul' };

  it('says the teacher is already marked present, with the IST check-in time', () => {
    const existing = { status: 'present' as const, checkInTime: new Date('2026-12-04T02:35:00Z') };
    const [w] = warningsOf(markTeacherAbsentAction, { choice, existing }, params);
    expect(w).toMatch(/^Rahul Verma is already marked present today \(checked in at 8:05\s?am\)\. Pressing Confirm changes it to absent\.$/i);
  });

  it('says when the teacher is already absent', () => {
    const w = warningsOf(markTeacherAbsentAction, { choice, existing: { status: 'absent' as const } }, params);
    expect(w).toEqual(['Rahul Verma is already marked absent today.']);
  });

  it('adds nothing when today is not marked yet', () => {
    expect(warningsOf(markTeacherAbsentAction, { choice, existing: null }, params)).toEqual([]);
  });
});
