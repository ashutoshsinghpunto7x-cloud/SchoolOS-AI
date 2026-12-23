import { describe, it, expect } from 'vitest';
import { matchEmployee } from './own-employee';

describe('finding a login\'s own staff record', () => {
  const teachers = [{ _id: 't1', email: 'yash.personal@gmail.com', loginEmail: 'yash@fnic.com' }];
  const employees = [
    { _id: 'e1', teacherId: 't1' },                 // HR record with no email, linked to the teacher
    { _id: 'e2', email: 'accounts@fnic.com' },
  ];
  it('finds a teacher through their login address on the Teacher record', () => {
    expect(matchEmployee('yash@fnic.com', employees, teachers)?._id).toBe('e1');
    expect(matchEmployee('YASH.personal@gmail.com', employees, teachers)?._id).toBe('e1');
  });
  it('finds office staff by the email on their staff record', () => {
    expect(matchEmployee('accounts@fnic.com', employees, [])?._id).toBe('e2');
  });
  it('finds nothing for an unknown login', () => {
    expect(matchEmployee('someone@else.com', employees, teachers)).toBeUndefined();
  });
});
