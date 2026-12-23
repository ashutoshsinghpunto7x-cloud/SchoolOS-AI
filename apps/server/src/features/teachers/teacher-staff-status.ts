/**
 * Whether a teacher's HR (Employee) record is active, from their Teacher
 * employment status. Only someone who has left or is barred is inactive.
 * 'applicant' was the old default every added or imported teacher kept, so
 * it is treated as working staff: at FNIC 35 of 42 teachers, class teachers
 * and timetabled teachers among them, were left 'applicant' and therefore
 * hidden from staff check-in, the presence board and the register.
 */
const LEFT_OR_BARRED = new Set(['resigned', 'retired', 'inactive', 'suspended']);

export function employeeStatusForTeacher(employmentStatus: string | undefined): 'active' | 'inactive' {
  return LEFT_OR_BARRED.has(employmentStatus ?? '') ? 'inactive' : 'active';
}
