import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { Teacher } from '../teachers/teacher.model';
import { StaffAttendanceRecord } from '../staff-attendance/staff-attendance.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { classNameVariants } from '../../lib/class-name';
import { attendanceRepository } from '../attendance/attendance.repository';
import { AuthContext } from '../../lib/auth-context';
import { extractQueryParams } from './query-params';

// "Was the class teacher of 6A present last Monday?" names a teacher only through the
// class, and usually a past day. The whole-staff count answers neither, so it is matched
// by keyword and answered from the records alone (no model call).

const CLASS_TEACHER = /\bclass\s*-?\s*teachers?\b|क्लास\s*टीचर|कक्षा\s*(?:अध्यापक|शिक्षक)/i;
const ATTENDANCE_WORD = /\b(?:present|absent|attendance|came|come|late|on\s+leave|aaya|aayi|aaye|aaye\s+the)\b|उपस्थित|अनुपस्थित|आए|आई/i;
const COMMAND = /^\s*(?:please\s+)?(?:mark|assign|appoint|make|change|set|send|message|notify|tell|ask|remind|call|open)\b/i;

export function isClassTeacherAttendanceQuestion(message: string): boolean {
  return CLASS_TEACHER.test(message) && ATTENDANCE_WORD.test(message) && !COMMAND.test(message);
}

const time = (d: Date) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Null when the message names no class, so normal routing can carry on. */
export async function buildClassTeacherAttendanceReply(ctx: AuthContext, message: string): Promise<string | null> {
  const q = await extractQueryParams(message, ctx);
  if (!q.className) return null;
  const label = `${q.className}${q.section ?? ''}`;
  const today = attendanceRepository.todayString();
  const date = q.date ?? today;
  if (date > today) return `${longDate(date)} hasn't happened yet, so there is no attendance for it.`;

  const assigned = await ClassTeacherAssignment.find({
    schoolId: ctx.schoolId, class: { $in: classNameVariants(q.className) }, ...(q.section ? { section: q.section } : {}),
  }).sort({ section: 1 }).lean();
  if (!assigned.length) return `No class teacher is set for class ${label}.`;

  const when = date === today ? 'today' : `on ${longDate(date)}`;
  const be = date === today ? 'is' : 'was';
  const lines = await Promise.all(assigned.map(async (a) => {
    const who = `${a.teacherName} (class teacher of ${a.class}${a.section})`;
    const [teacher, leave] = await Promise.all([
      Teacher.findOne({ _id: a.teacherId, schoolId: ctx.schoolId }).select('employeeId').lean(),
      LeaveRequest.findOne({ schoolId: ctx.schoolId, teacherId: a.teacherId, status: 'approved', dateFrom: { $lte: date }, dateTo: { $gte: date } }).select('leaveType').lean(),
    ]);
    const row = teacher?.employeeId
      ? await StaffAttendanceRecord.findOne({ schoolId: ctx.schoolId, employeeId: teacher.employeeId, date }).lean()
      : null;
    const at = row?.checkIn?.time ? `, checked in at ${time(row.checkIn.time)}` : '';
    if (row && row.status !== 'absent') {
      const how = row.status === 'late' ? 'present but late' : row.status === 'half_day' ? 'present for a half day' : 'present';
      return `${who} ${be} ${how} ${when}${at}.`;
    }
    if (leave) return `${who} ${be} on approved leave ${when}.`;
    if (row) return `${who} ${be} absent ${when}.`;
    return `No attendance is recorded for ${who} ${when}, so I can't say whether they were present.`;
  }));
  return lines.join('\n');
}
