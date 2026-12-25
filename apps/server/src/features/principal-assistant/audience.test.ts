import { beforeEach, describe, expect, it, vi } from 'vitest';

// Who a message goes to: a missing class must never widen it to the whole school, and the number
// on the card must be the number of people it really reaches. No database is used here.

const studentFind = vi.hoisted(() => vi.fn());
vi.mock('../students/student.model', () => ({ Student: { find: studentFind } }));
const teacherFind = vi.hoisted(() => vi.fn());
vi.mock('../teachers/teacher.model', () => ({ Teacher: { find: teacherFind } }));
const links = vi.hoisted(() => vi.fn());
vi.mock('../teachers/teacher-user-link', () => ({ linkTeachersToUsers: links }));

import type { AuthContext } from '../../lib/auth-context';
import { communicationService } from '../communications/communication.service';
import { teachersReached } from './action-notify';
import { sendNoticeAction } from './actions/office.actions';

beforeEach(() => {
  vi.clearAllMocks();
  studentFind.mockReturnValue({ lean: async () => [{ _id: '1', parentPhone: '9' }] });
  teacherFind.mockResolvedValue([{ _id: 'a' }, { _id: 'b' }, { _id: 'c' }]);
  // b has no login; c's address belongs to someone who is not a teacher.
  links.mockResolvedValue(new Map([['a', { role: 'teacher' }], ['c', { role: 'accountant' }]]));
});

describe('parents of one class', () => {
  it.each([undefined, '', '  '])('reaches nobody when the class is %j', async (className) => {
    expect(await communicationService.resolveBroadcastStudents('S1', 'class_parents', className)).toEqual([]);
    expect(studentFind).not.toHaveBeenCalled();
  });
  it('looks only at the class named', async () => {
    await communicationService.resolveBroadcastStudents('S1', 'class_parents', '6', 'a');
    const filter = studentFind.mock.calls[0]![0];
    expect(filter.class.$in).toContain('6');
    expect(filter.section).toBe('A');
  });
});

describe('a notice to all teachers', () => {
  it('counts only teachers with a teacher login', async () => {
    expect(await teachersReached('S1')).toEqual({ reached: 1, noLogin: 2 });
  });
  it('says so on the card', async () => {
    const params = { audience: 'teachers' as const, className: '', section: '', title: 'T', message: 'M' };
    const card = sendNoticeAction.describePreview(await sendNoticeAction.buildPreview({ schoolId: 'S1' } as AuthContext, params), params);
    expect(card.fields.find((f) => f.key === 'recipients')?.value).toBe('1 teacher');
    expect(JSON.stringify(card)).toContain('2 teachers without an app login will not get it.');
  });
});
