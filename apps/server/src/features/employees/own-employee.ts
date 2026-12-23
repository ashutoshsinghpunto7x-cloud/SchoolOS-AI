import { Employee, IEmployee, EmployeeRole } from './employee.model';
import { Teacher } from '../teachers/teacher.model';
import { userRepository } from '../users/user.repository';
import { teacherLoginCandidates } from '../teachers/teacher-user-link';
import { auditService } from '../audit/audit.service';
import { logger } from '../../lib/logger';
import type { AuthContext } from '../../lib/auth-context';

/**
 * The logged-in person's own staff (Employee) record, for self check-in.
 *
 * Only `Employee.userId` used to be checked, and on the live school just 1 of
 * 41 teacher records had it — so 40 teachers got "Your employee record not
 * found" on Check In, and the principal/office staff (who have no Employee
 * record at all) could never use location attendance.
 *
 * Order: userId → the login's email on the Employee → the Teacher whose login
 * address is that email, via Employee.teacherId. A match found by address is
 * linked (userId saved) so the next lookup is direct. Office roles with no
 * record get a minimal one on first check-in; teachers never do (their
 * record comes from HR, and a duplicate would split their attendance).
 */
const OFFICE_ROLE: Record<string, EmployeeRole> = {
  principal: 'principal', accountant: 'accountant', reception: 'receptionist',
  admin: 'other', incharge: 'other', academic_coordinator: 'other', operations_manager: 'other',
};

export interface EmployeeCandidate { _id: unknown; userId?: string; email?: string; teacherId?: string }

/** Picks the employee for a login email from what was loaded; pure, for tests. */
export function matchEmployee(
  email: string,
  employees: EmployeeCandidate[],
  teachers: { _id: unknown; email?: string; loginEmail?: string }[],
): EmployeeCandidate | undefined {
  const e = email.trim().toLowerCase();
  const byEmail = employees.filter((x) => x.email?.trim().toLowerCase() === e);
  if (byEmail.length === 1) return byEmail[0];
  const teacher = teachers.find((t) => teacherLoginCandidates(t).includes(e));
  if (teacher) {
    const viaTeacher = employees.find((x) => x.teacherId === String(teacher._id));
    if (viaTeacher) return viaTeacher;
  }
  return byEmail[0];
}

export async function resolveOwnEmployee(
  ctx: AuthContext,
  create: ((data: Record<string, unknown>) => Promise<IEmployee>) | null,
  nextEmployeeId: () => Promise<string>,
): Promise<IEmployee | null> {
  const direct = await Employee.findOne({ userId: ctx.userId, schoolId: ctx.schoolId, isDeleted: false }).lean<IEmployee>();
  if (direct) return direct;

  const user = await userRepository.findById(ctx.userId, ctx.schoolId);
  if (!user?.email) return null;
  const email = user.email.trim().toLowerCase();

  const teachers = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, $or: [{ email }, { loginEmail: email }] })
    .select('email loginEmail').lean<{ _id: unknown; email?: string; loginEmail?: string }[]>();
  const employees = await Employee.find({
    schoolId: ctx.schoolId, isDeleted: false,
    $or: [{ email: new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }, { teacherId: { $in: teachers.map((t) => String(t._id)) } }],
  }).select('userId email teacherId').lean<EmployeeCandidate[]>();

  const hit = matchEmployee(email, employees.filter((x) => !x.userId || x.userId === ctx.userId), teachers);
  if (hit) {
    const linked = await Employee.findOneAndUpdate(
      { _id: hit._id, schoolId: ctx.schoolId, $or: [{ userId: { $exists: false } }, { userId: null }, { userId: ctx.userId }] },
      { $set: { userId: ctx.userId } },
      { new: true },
    ).lean<IEmployee>();
    if (linked) {
      logger.info('[Employee] Linked login to staff record by email', { schoolId: ctx.schoolId, employeeId: linked.employeeId });
      return linked;
    }
  }

  const role = OFFICE_ROLE[user.role];
  if (!role || !create) return null; // a teacher without an HR record: HR has to add them

  const employee = await create({
    fullName: `${user.firstName} ${user.lastName}`.trim(),
    gender: 'other',
    employeeId: await nextEmployeeId(),
    phone: user.phone?.trim() || 'not set',
    email,
    designation: role === 'other' ? user.role.replace(/_/g, ' ') : role.replace(/_/g, ' '),
    role,
    status: 'active',
    userId: ctx.userId,
    schoolId: ctx.schoolId,
    createdBy: 'Auto: first check-in',
  });
  auditService.log({
    userId: ctx.userId, userDisplayName: ctx.displayName, action: 'employee.created', resource: 'employees',
    resourceId: String(employee._id), details: { auto: 'first_self_check_in', role }, ip: ctx.ip, schoolId: ctx.schoolId,
  });
  return employee;
}
