import type { AuthContext } from '../../lib/auth-context';
import { dutiesForTeacher, teacherForUser, classKey } from '../attendance/attendance-access';
import { attendanceRepository } from '../attendance/attendance.repository';
import { timetableRepository } from '../timetable/timetable.repository';
import { Employee } from '../employees/employee.model';

// ── Who is asking, and which rows are theirs ─────────────────────────────────
// Built on the server from the signed-in user. Nothing here ever comes from the
// chat text or from the model, so a message can never widen what a person sees.

export const BRAIN_ROLES = [
  'admin', 'principal', 'incharge', 'teacher', 'accountant', 'reception', 'operations_manager', 'academic_coordinator',
] as const;
export type BrainRole = (typeof BRAIN_ROLES)[number];

export const isBrainRole = (role: string): role is BrainRole => (BRAIN_ROLES as readonly string[]).includes(role);

export interface TeacherScope {
  id: string;
  name: string;
  /** Classes on this teacher's timetable, plus the ones they are class teacher of or covering today. */
  classes: { class: string; section: string }[];
  classTeacherOf: { class: string; section: string }[];
}

export interface BrainScope {
  ctx: AuthContext;
  role: BrainRole;
  /** School calendar day (IST), YYYY-MM-DD. */
  today: string;
  /** Set only for teachers. */
  teacher: TeacherScope | null;
  /** Employee record ids of the signed-in person, for "my own attendance". */
  employeeIds: string[];
}

export async function resolveScope(ctx: AuthContext): Promise<BrainScope | null> {
  if (!isBrainRole(ctx.role)) return null;
  const today = attendanceRepository.todayString();
  const scope: BrainScope = { ctx, role: ctx.role, today, teacher: null, employeeIds: [] };
  if (ctx.role !== 'teacher') return scope;

  const teacher = await teacherForUser(ctx);
  // A login with no teacher record sees no class at all rather than every class.
  if (!teacher) return { ...scope, teacher: { id: '', name: ctx.displayName, classes: [], classTeacherOf: [] } };

  const id = String(teacher._id);
  const [timetables, duties, employees] = await Promise.all([
    timetableRepository.getTeacherSchedule(ctx.schoolId, id),
    dutiesForTeacher(ctx.schoolId, id, today),
    Employee.find({ schoolId: ctx.schoolId, isDeleted: false, $or: [{ teacherId: id }, { userId: ctx.userId }] }).select('_id').lean<{ _id: unknown }[]>(),
  ]);
  const classes = new Map<string, { class: string; section: string }>();
  for (const c of [...timetables, ...duties]) classes.set(classKey(c.class, c.section), { class: c.class, section: c.section });
  return {
    ...scope,
    teacher: {
      id,
      name: teacher.fullName,
      classes: [...classes.values()],
      classTeacherOf: duties.filter((d) => d.reason === 'class_teacher').map((d) => ({ class: d.class, section: d.section })),
    },
    employeeIds: employees.map((e) => String(e._id)),
  };
}
