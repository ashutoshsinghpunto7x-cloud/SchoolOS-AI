import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../users/user.repository', () => ({ userRepository: { findByEmails: vi.fn() } }));
import { userRepository } from '../users/user.repository';
import { teacherLoginCandidates, pickLinkedUser, linkTeachersToUsers } from './teacher-user-link';

describe('teacher ↔ login link', () => {
  beforeEach(() => vi.clearAllMocks());

  it('prefers loginEmail, falls back to contact email, de-dupes and lowercases', () => {
    expect(teacherLoginCandidates({ _id: 1, loginEmail: ' A@School.com ', email: 'a@gmail.com' })).toEqual(['a@school.com', 'a@gmail.com']);
    expect(teacherLoginCandidates({ _id: 1, loginEmail: 'x@y.com', email: 'X@y.com' })).toEqual(['x@y.com']);
    expect(teacherLoginCandidates({ _id: 1 })).toEqual([]);
  });

  it('picks the login account over a stray account on the contact email', () => {
    const map = new Map([['a@school.com', 'login'], ['a@gmail.com', 'old']]);
    expect(pickLinkedUser({ _id: 1, loginEmail: 'a@school.com', email: 'a@gmail.com' }, map)).toBe('login');
    expect(pickLinkedUser({ _id: 1, email: 'a@gmail.com' }, map)).toBe('old');
  });

  it('links a teacher whose login differs from their contact email, within the school only', async () => {
    vi.mocked(userRepository.findByEmails).mockResolvedValue([
      { _id: 'u1', email: 'jsmith@fnic.com', schoolId: 's1', role: 'teacher' },
      { _id: 'u2', email: 'other@x.com', schoolId: 's2', role: 'teacher' },
    ] as never);
    const map = await linkTeachersToUsers([
      { _id: 't1', email: 'john.personal@gmail.com', loginEmail: 'jsmith@fnic.com' },
      { _id: 't2', email: 'other@x.com' },
    ], 's1');
    expect(String(map.get('t1')?._id)).toBe('u1');
    expect(map.has('t2')).toBe(false); // other school's account never links
  });
});
