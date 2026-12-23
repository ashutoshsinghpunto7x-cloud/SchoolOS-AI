import { describe, it, expect } from 'vitest';
import { employeeStatusForTeacher } from './teacher-staff-status';

describe('employeeStatusForTeacher', () => {
  it('keeps working teachers on staff, including the old applicant default', () => {
    for (const s of ['active', 'applicant', 'on_leave', undefined]) expect(employeeStatusForTeacher(s)).toBe('active');
  });
  it('takes teachers who left or are barred off staff', () => {
    for (const s of ['resigned', 'retired', 'inactive', 'suspended']) expect(employeeStatusForTeacher(s)).toBe('inactive');
  });
});
