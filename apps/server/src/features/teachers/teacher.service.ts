import { teacherRepository, PaginatedTeachers, FindTeachersOptions } from './teacher.repository';
import { teacherNoteRepository } from './teacher.note.repository';
import {
  createTeacherSchema, updateTeacherSchema, changeStatusSchema,
  listTeachersSchema, createNoteSchema, updateNoteSchema,
} from './teacher.validation';
import { Teacher, ITeacher } from './teacher.model';
import { ITeacherNote } from './teacher.note.model';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import { User, IUser } from '../users/user.model';
import { userRepository } from '../users/user.repository';
import { createTeacherLoginSchema, updateTeacherLoginEmailSchema } from '../users/user.validation';
import { nextSequence } from '../../lib/counter.model';
import bcrypt from 'bcrypt';
import { SalaryRecord } from '../salary/salary.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { TeacherTimetable } from '../teacher-timetable/teacher-timetable.model';
import { Timetable } from '../timetable/timetable.model';
import { Employee } from '../employees/employee.model';
import { employeeRepository } from '../employees/employee.repository';
import { employeeStatusForTeacher } from './teacher-staff-status';
import { employeeIdCounterKey, seedEmployeeIdSequence } from '../employees/employee-id.util';

const LOGIN_SALT_ROUNDS = 12;

export interface TeacherLoginStatus {
  teacherId: string;
  fullName: string;
  employeeId: string;
  email?: string;
  hasLogin: boolean;
  /** Admin-generated school login address (e.g. jsmith@fnic.com) — separate
   *  from `email`, the teacher's own contact address. */
  loginEmail?: string;
  /** Legacy admin-issued username, from logins created before loginEmail existed. */
  username?: string;
}

/** First token as firstName, remainder as lastName — User requires both, but a
 *  Teacher record only has one fullName field. Falls back to a placeholder
 *  lastName for single-word names so the User document still validates. */
const HONORIFIC_PREFIX = /^(mr|mrs|ms|miss|mx|dr|prof)\.?$/i;

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  while (parts.length > 1 && HONORIFIC_PREFIX.test(parts[0])) parts.shift();
  const firstName = parts[0] || fullName;
  const lastName = parts.slice(1).join(' ') || 'Teacher';
  return { firstName, lastName };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Atomically incremented per school+year, so concurrent creates (e.g. every
// row of a bulk import batch processed in parallel) each get a distinct
// number in one DB round trip — no read-then-write race, no retries needed.
// `seedFrom` continues from the existing teacher count the first time this
// key is ever used, so schools with pre-existing teachers don't restart at 1.
// Teachers can also be created via the Employee feature (employee.service.ts),
// which uses a separate counter and writes a linked Teacher with the same ID —
// so this sequence and that one can independently produce the same string.
// Re-draw from the counter until the candidate is free in both collections,
// rather than trusting the counter alone (see employee.service.ts's
// generateEmployeeId for the matching guard on that side).
const generateEmployeeId = async (schoolId: string): Promise<string> => {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const seq = await nextSequence(
      employeeIdCounterKey(schoolId, year),
      () => seedEmployeeIdSequence(schoolId, year)
    );
    const candidate = `EMP-${year}-${String(seq).padStart(4, '0')}`;

    const [teacherClash, employeeClash] = await Promise.all([
      teacherRepository.findByEmployeeId(candidate, schoolId),
      Employee.findOne({ employeeId: candidate, schoolId, isDeleted: false }).lean(),
    ]);
    if (!teacherClash && !employeeClash) return candidate;
  }
  throw new ValidationError('Could not generate a unique employee ID — please try again.');
};

// ── Service ───────────────────────────────────────────────────────────────────

export const teacherService = {
  async createTeacher(rawInput: unknown, ctx: AuthContext): Promise<ITeacher> {
    const data = createTeacherSchema.parse(rawInput);
    const employeeId = await generateEmployeeId(ctx.schoolId);

    const teacher = await teacherRepository.create({
      ...data,
      employeeId,
      schoolId: ctx.schoolId,
      createdBy: ctx.displayName,
    });

    // Mirror a linked Employee record so HR Management (payroll, HR-side
    // attendance) — which is keyed on Employee, not Teacher — sees this
    // teacher too. Mirrors the reverse direction already done in
    // employee.service.ts's createEmployee for role: 'teacher'. Best-effort:
    // a failure here shouldn't block teacher creation, since Employee is a
    // secondary HR projection of the same person, not the source of truth.
    // One retry absorbs transient write errors — a prior version of this
    // mirror had no retry and silently left ~30 teachers without an Employee
    // record until a manual backfill script was run (see
    // scripts/backfill-teacher-employees.ts).
    const employeePayload = {
      fullName: data.fullName,
      gender: data.gender,
      dateOfBirth: data.dateOfBirth,
      employeeId,
      phone: data.phone,
      alternatePhone: data.alternatePhone,
      email: data.email,
      address: data.address,
      designation: 'Teacher',
      department: data.department,
      joiningDate: data.joiningDate,
      role: 'teacher' as const,
      status: employeeStatusForTeacher(data.employmentStatus),
      teacherId: teacher._id.toString(),
      schoolId: ctx.schoolId,
      createdBy: ctx.displayName,
    };
    let mirrorError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await employeeRepository.create(employeePayload);
        mirrorError = undefined;
        break;
      } catch (err) {
        mirrorError = err;
      }
    }
    if (mirrorError) {
      auditService.log({
        userId: ctx.userId,
        userDisplayName: ctx.displayName,
        action: 'teacher.employee_mirror_failed',
        resource: 'teachers',
        resourceId: teacher._id.toString(),
        details: { error: mirrorError instanceof Error ? mirrorError.message : 'unknown error' },
        ip: ctx.ip,
        schoolId: ctx.schoolId,
      });
    }

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.created',
      resource: 'teachers',
      resourceId: teacher._id.toString(),
      details: { fullName: data.fullName, employeeId },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return teacher;
  },

  async listTeachers(rawQuery: unknown, ctx: AuthContext): Promise<PaginatedTeachers> {
    const opts = listTeachersSchema.parse(rawQuery);
    const options: FindTeachersOptions = {
      page:       opts.page,
      limit:      opts.limit,
      search:     opts.search,
      department: opts.department,
      status:     opts.status,
      subject:    opts.subject,
      class:      opts.class,
      sortBy:     opts.sortBy,
      sortOrder:  opts.sortOrder,
    };
    return teacherRepository.findAll(ctx.schoolId, options);
  },

  async searchTeachers(ctx: AuthContext, search?: string): Promise<(ITeacher & { hasEmployeeRecord: boolean })[]> {
    const teachers = await teacherRepository.findForSearch(ctx.schoolId, search);
    const existing = await employeeRepository.findExistingEmployeeIds(
      teachers.map((t) => t.employeeId),
      ctx.schoolId
    );
    return teachers.map((t) => ({ ...t, hasEmployeeRecord: existing.has(t.employeeId) })) as (ITeacher & { hasEmployeeRecord: boolean })[];
  },

  async getTeacher(id: string, ctx: AuthContext): Promise<ITeacher> {
    const teacher = await teacherRepository.findById(id, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');
    return teacher;
  },

  async updateTeacher(id: string, rawInput: unknown, ctx: AuthContext): Promise<ITeacher> {
    const data = updateTeacherSchema.parse(rawInput);
    if (!Object.keys(data).length) throw new ValidationError('No fields to update');

    const teacher = await teacherRepository.update(id, ctx.schoolId, {
      ...data,
      updatedBy: ctx.displayName,
    });
    if (!teacher) throw new NotFoundError('Teacher');

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.updated',
      resource: 'teachers',
      resourceId: id,
      details: { fields: Object.keys(data) },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return teacher;
  },

  async updatePhoto(id: string, dataUri: string, ctx: AuthContext): Promise<ITeacher> {
    const teacher = await teacherRepository.updatePhoto(id, ctx.schoolId, dataUri, ctx.displayName);
    if (!teacher) throw new NotFoundError('Teacher');

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'teacher.updated', resource: 'teachers', resourceId: id,
      details: { fields: ['photoUrl'] }, ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return teacher;
  },

  async removePhoto(id: string, ctx: AuthContext): Promise<ITeacher> {
    const teacher = await teacherRepository.updatePhoto(id, ctx.schoolId, undefined, ctx.displayName);
    if (!teacher) throw new NotFoundError('Teacher');
    return teacher;
  },

  async changeStatus(id: string, rawInput: unknown, ctx: AuthContext): Promise<ITeacher> {
    const { status, reason } = changeStatusSchema.parse(rawInput);

    const existing = await teacherRepository.findById(id, ctx.schoolId);
    if (!existing) throw new NotFoundError('Teacher');

    const teacher = await teacherRepository.changeStatus(id, ctx.schoolId, status, ctx.displayName);
    if (!teacher) throw new NotFoundError('Teacher');
    // Keep the HR record in step, so a teacher who leaves drops off staff
    // check-in and one who returns is back on it.
    await Employee.updateOne(
      { schoolId: ctx.schoolId, teacherId: id, isDeleted: false },
      { $set: { status: employeeStatusForTeacher(status), updatedBy: ctx.displayName } },
    );

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.status_changed',
      resource: 'teachers',
      resourceId: id,
      details: { from: existing.employmentStatus, to: status, reason },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return teacher;
  },

  /**
   * Permanent delete — removes the Teacher record and cascades every record
   * that belongs to them (salary history, leave requests, their personal
   * timetable), and strips them out of any class timetable they were
   * assigned to. Irreversible, so a full snapshot of the deleted teacher
   * plus cascade counts is captured in the audit log — since the record
   * itself won't exist afterward for future lookups.
   */
  async deleteTeacher(id: string, ctx: AuthContext): Promise<void> {
    const teacher = await teacherRepository.findById(id, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');

    const [salaryResult, leaveResult, teacherTimetableResult, classTimetableResult] = await Promise.all([
      SalaryRecord.deleteMany({ schoolId: ctx.schoolId, teacherId: id }),
      LeaveRequest.deleteMany({ schoolId: ctx.schoolId, teacherId: id }),
      TeacherTimetable.deleteMany({ schoolId: ctx.schoolId, teacherId: id }),
      Timetable.updateMany(
        { schoolId: ctx.schoolId, 'entries.teacherId': id },
        { $set: { 'entries.$[e].teacherId': undefined, 'entries.$[e].teacherName': undefined } },
        { arrayFilters: [{ 'e.teacherId': id }] },
      ),
    ]);

    const deleted = await teacherRepository.hardDelete(id, ctx.schoolId);
    if (!deleted) throw new NotFoundError('Teacher');

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.deleted',
      resource: 'teachers',
      resourceId: id,
      details: {
        deletedRecord: {
          fullName: teacher.fullName, employeeId: teacher.employeeId, email: teacher.email,
          phone: teacher.phone, department: teacher.department, employmentStatus: teacher.employmentStatus,
        },
        cascaded: {
          salaryRecords: salaryResult.deletedCount,
          leaveRequests: leaveResult.deletedCount,
          teacherTimetables: teacherTimetableResult.deletedCount,
          classTimetableEntriesCleared: classTimetableResult.modifiedCount,
        },
      },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });
  },

  // ── Link to User Account ───────────────────────────────────────────────────

  async linkUserAccount(teacherId: string, rawInput: unknown, ctx: AuthContext): Promise<ITeacher> {
    const { userId } = (rawInput as { userId?: unknown });
    if (!userId || typeof userId !== 'string') throw new ValidationError('userId is required');

    // Verify user exists and has teacher role
    const user = await User.findOne({ _id: userId, schoolId: ctx.schoolId })
      .select('email role firstName lastName')
      .lean() as Pick<IUser, 'email' | 'role' | 'firstName' | 'lastName'> | null;

    if (!user) throw new NotFoundError('User');
    if (user.role !== 'teacher') throw new ValidationError('Selected user does not have the Teacher role');
    if (!user.email) throw new ValidationError('Selected user has no email address');

    const teacher = await teacherRepository.findById(teacherId, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');

    const updated = await teacherRepository.update(teacherId, ctx.schoolId, {
      email: user.email,
      updatedBy: ctx.displayName,
    });
    if (!updated) throw new NotFoundError('Teacher');

    auditService.log({
      userId:          ctx.userId,
      userDisplayName: ctx.displayName,
      action:          'teacher.linked_user',
      resource:        'teachers',
      resourceId:      teacherId,
      details:         { linkedUserId: userId, linkedEmail: user.email },
      ip:              ctx.ip,
      schoolId:        ctx.schoolId,
    });

    return updated;
  },

  // ── Login Provisioning ──────────────────────────────────────────────────────
  // Teachers are imported from a spreadsheet and have no self-signup flow, so
  // an admin issues them a login directly: a school login email the admin
  // generates (e.g. jsmith@fnic.com — kept separate from the teacher's own
  // contact `email`, which may not even be on file) plus a password the admin
  // chooses and hands off to the teacher out of band. Older logins created
  // before `loginEmail` existed are still linked via the legacy email match.

  async listLoginStatus(ctx: AuthContext): Promise<TeacherLoginStatus[]> {
    const teachers = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false })
      .select('fullName employeeId email loginEmail')
      .sort({ fullName: 1 })
      .lean<{ _id: { toString(): string }; fullName: string; employeeId: string; email?: string; loginEmail?: string }[]>();

    const emails = teachers.flatMap((t) => [t.email, t.loginEmail]).filter((e): e is string => !!e);
    const users = emails.length
      ? await User.find({ schoolId: ctx.schoolId, role: 'teacher', email: { $in: emails } })
          .select('email username')
          .lean<{ email: string; username?: string }[]>()
      : [];
    const userByEmail = new Map(users.map((u) => [u.email, u]));

    return teachers.map((t) => {
      const linked = (t.loginEmail ? userByEmail.get(t.loginEmail) : undefined)
        ?? (t.email ? userByEmail.get(t.email) : undefined);
      return {
        teacherId: t._id.toString(),
        fullName: t.fullName,
        employeeId: t.employeeId,
        email: t.email,
        hasLogin: !!linked,
        loginEmail: t.loginEmail,
        username: linked?.username,
      };
    });
  },

  async createLogin(teacherId: string, rawInput: unknown, ctx: AuthContext): Promise<{ teacherId: string; loginEmail: string }> {
    const { loginEmail, password } = createTeacherLoginSchema.parse(rawInput);

    const teacher = await teacherRepository.findById(teacherId, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');
    if (teacher.loginEmail) throw new ValidationError('This teacher already has login credentials.');
    if (teacher.email) {
      const legacyUser = await userRepository.findByEmail(teacher.email);
      if (legacyUser) throw new ValidationError('This teacher already has login credentials.');
    }

    const emailTaken = await userRepository.findByEmail(loginEmail);
    if (emailTaken) throw new ValidationError('That login email is already in use.');

    const passwordHash = await bcrypt.hash(password, LOGIN_SALT_ROUNDS);
    const { firstName, lastName } = splitFullName(teacher.fullName);

    await userRepository.create({
      firstName,
      lastName,
      email: loginEmail,
      passwordHash,
      role: 'teacher',
      schoolId: ctx.schoolId,
      createdBy: ctx.userId,
    });

    await Teacher.updateOne({ _id: teacherId, schoolId: ctx.schoolId }, { $set: { loginEmail } });

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.login_created',
      resource: 'teachers',
      resourceId: teacherId,
      details: { loginEmail },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return { teacherId, loginEmail };
  },

  async updateLoginEmail(teacherId: string, rawInput: unknown, ctx: AuthContext): Promise<{ teacherId: string; loginEmail: string }> {
    const { loginEmail } = updateTeacherLoginEmailSchema.parse(rawInput);

    const teacher = await teacherRepository.findById(teacherId, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');

    const currentLoginEmail = teacher.loginEmail ?? teacher.email;
    if (!currentLoginEmail) throw new ValidationError('This teacher has no login credentials to update.');

    const user = await userRepository.findByEmail(currentLoginEmail);
    if (!user || user.role !== 'teacher') throw new ValidationError('This teacher has no login credentials to update.');

    if (loginEmail !== currentLoginEmail) {
      const emailTaken = await userRepository.findByEmail(loginEmail);
      if (emailTaken) throw new ValidationError('That login email is already in use.');
    }

    await User.updateOne({ _id: user._id }, { $set: { email: loginEmail } });
    await Teacher.updateOne({ _id: teacherId, schoolId: ctx.schoolId }, { $set: { loginEmail } });

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.login_email_updated',
      resource: 'teachers',
      resourceId: teacherId,
      details: { from: currentLoginEmail, to: loginEmail },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return { teacherId, loginEmail };
  },

  async deleteLogin(teacherId: string, ctx: AuthContext): Promise<void> {
    const teacher = await teacherRepository.findById(teacherId, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');

    const loginEmail = teacher.loginEmail ?? teacher.email;
    if (!loginEmail) throw new ValidationError('This teacher has no login credentials to delete.');

    const user = await userRepository.findByEmail(loginEmail);
    if (user && user.role === 'teacher') {
      await User.deleteOne({ _id: user._id });
    }
    await Teacher.updateOne({ _id: teacherId, schoolId: ctx.schoolId }, { $unset: { loginEmail: '' } });

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.login_deleted',
      resource: 'teachers',
      resourceId: teacherId,
      details: { loginEmail },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });
  },

  // ── Notes ──────────────────────────────────────────────────────────────────

  async createNote(teacherId: string, rawInput: unknown, ctx: AuthContext): Promise<ITeacherNote> {
    const teacher = await teacherRepository.findById(teacherId, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');

    const { content, type } = createNoteSchema.parse(rawInput);

    const note = await teacherNoteRepository.create({
      teacherId,
      schoolId: ctx.schoolId,
      type,
      content,
      createdByName: ctx.displayName,
      createdById: ctx.userId,
    });

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.note_added',
      resource: 'teacher_notes',
      resourceId: note._id.toString(),
      details: { teacherId, type },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return note;
  },

  async listNotes(teacherId: string, ctx: AuthContext): Promise<ITeacherNote[]> {
    const teacher = await teacherRepository.findById(teacherId, ctx.schoolId);
    if (!teacher) throw new NotFoundError('Teacher');
    return teacherNoteRepository.findByTeacher(teacherId, ctx.schoolId);
  },

  async updateNote(teacherId: string, noteId: string, rawInput: unknown, ctx: AuthContext): Promise<ITeacherNote> {
    const data = updateNoteSchema.parse(rawInput);
    if (!data.content && !data.type) throw new ValidationError('No fields to update');

    const existing = await teacherNoteRepository.findById(noteId, teacherId, ctx.schoolId);
    if (!existing) throw new NotFoundError('Note');

    const note = await teacherNoteRepository.update(noteId, teacherId, data);
    if (!note) throw new NotFoundError('Note');

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.note_updated',
      resource: 'teacher_notes',
      resourceId: noteId,
      details: { teacherId, fields: Object.keys(data) },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });

    return note;
  },

  async deleteNote(teacherId: string, noteId: string, ctx: AuthContext): Promise<void> {
    const existing = await teacherNoteRepository.findById(noteId, teacherId, ctx.schoolId);
    if (!existing) throw new NotFoundError('Note');

    const deleted = await teacherNoteRepository.softDelete(noteId, teacherId, ctx.schoolId);
    if (!deleted) throw new NotFoundError('Note');

    auditService.log({
      userId: ctx.userId,
      userDisplayName: ctx.displayName,
      action: 'teacher.note_deleted',
      resource: 'teacher_notes',
      resourceId: noteId,
      details: { teacherId },
      ip: ctx.ip,
      schoolId: ctx.schoolId,
    });
  },
};
