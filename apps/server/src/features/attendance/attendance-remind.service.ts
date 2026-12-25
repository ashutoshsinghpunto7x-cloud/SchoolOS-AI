import type { RemindUnmarkedResult } from '@schoolos/types';
import { ChatMessage } from '../staff-chat/staff-chat.model';
import { staffChatService, dmKey } from '../staff-chat/staff-chat.service';
import { teacherRepository } from '../teachers/teacher.repository';
import { linkTeachersToUsers } from '../teachers/teacher-user-link';
import { auditService } from '../audit/audit.service';
import type { AuthContext } from '../../lib/auth-context';
import { attendanceRepository } from './attendance.repository';
import { findUnmarkedClasses, isNonSchoolDay } from './attendance-reminder.job';

/** A second tap within this window doesn't ping the same teacher again. */
export const REMIND_COOLDOWN_MS = 10 * 60 * 1000;

const label = (c: { class: string; section: string }) => `${c.class}-${c.section}`;

/** "6-A", "6-A and 7-B", "6-A, 7-B and 8-C" */
export function joinClasses(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

/**
 * Principal's "Remind all" on the class-attendance card. Every class-section
 * with no attendance saved today → its class teacher gets one high-priority
 * message in their 1:1 chat with the principal (which also pops up on their
 * screen until acknowledged), linking straight to that class's register.
 */
export interface RemindTarget {
  /** Only this class (the principal tapped one tile, or named one); every section of it when no section is given. */
  class?: string;
  section?: string;
  /** The principal's own words; replaces the standard text. */
  message?: string;
}

export async function remindUnmarkedAttendance(ctx: AuthContext, now = new Date(), target: RemindTarget = {}): Promise<RemindUnmarkedResult> {
  const date = attendanceRepository.todayString();
  // Never ping teachers on a Sunday or a school holiday (A3).
  if (await isNonSchoolDay(ctx.schoolId, date)) {
    return { date, unmarked: [], reminded: [], recentlyReminded: [], noTeacher: [], nonSchoolDay: true };
  }
  const found0 = await findUnmarkedClasses(ctx.schoolId, date);
  const { markersByClass, key } = found0;
  const unmarked = target.class
    ? found0.unmarked.filter((c) => key(c.class, target.section ? c.section : '') === key(target.class!, target.section ?? ''))
    : found0.unmarked;
  const custom = target.message?.trim().slice(0, 500);

  const perTeacher = new Map<string, { class: string; section: string }[]>();
  const noTeacher: string[] = [];
  for (const c of unmarked) {
    const markers = markersByClass.get(key(c.class, c.section)) ?? [];
    if (!markers.length) { noTeacher.push(label(c)); continue; }
    for (const teacherId of markers) perTeacher.set(teacherId, [...(perTeacher.get(teacherId) ?? []), c]);
  }

  // Teacher record → login account (loginEmail, then contact email).
  const teachers = await teacherRepository.findByIds([...perTeacher.keys()], ctx.schoolId);
  const userByTeacher = await linkTeachersToUsers(teachers, ctx.schoolId);

  const reminded: RemindUnmarkedResult['reminded'] = [];
  const recentlyReminded: string[] = [];
  const since = new Date(now.getTime() - REMIND_COOLDOWN_MS);

  for (const teacher of teachers) {
    const classes = perTeacher.get(String(teacher._id)) ?? [];
    if (!classes.length) continue; // not one of the classes being reminded
    const user = userByTeacher.get(String(teacher._id));
    if (!user || user.role !== 'teacher' || user.status !== 'active') {
      noTeacher.push(...classes.map(label));
      continue;
    }
    const userId = String(user._id);
    const recent = await ChatMessage.exists({
      schoolId: ctx.schoolId, roomKey: dmKey(ctx.userId, userId), senderUserId: ctx.userId,
      priority: 'high', createdAt: { $gte: since },
    });
    if (recent) { recentlyReminded.push(teacher.fullName); continue; }

    const labels = classes.map(label);
    const body = custom || `Attendance for ${joinClasses(labels)} hasn't been marked yet today. Please mark it now.`;
    const actionPath = classes.length === 1
      ? `/teacher/attendance/${encodeURIComponent(classes[0].class)}/${encodeURIComponent(classes[0].section)}`
      : '/teacher/classes';
    try {
      await staffChatService.sendUrgentDirect(userId, body, ctx, { actionPath });
      reminded.push({ teacherName: teacher.fullName, classes: labels });
    } catch {
      noTeacher.push(...labels); // e.g. the account was just deactivated
    }
  }
  // Assigned to a teacher id that no longer exists.
  const found = new Set(teachers.map((t) => String(t._id)));
  for (const [teacherId, classes] of perTeacher) if (!found.has(teacherId)) noTeacher.push(...classes.map(label));

  auditService.log({
    userId: ctx.userId, userDisplayName: ctx.displayName,
    action: 'attendance.reminder_sent', resource: 'attendance', resourceId: date,
    details: { target: target.class ? `${target.class}-${target.section}` : 'all', unmarked: unmarked.length, reminded: reminded.length, noTeacher: noTeacher.length },
    ip: ctx.ip, schoolId: ctx.schoolId,
  });

  return { date, unmarked: unmarked.map(label), reminded, recentlyReminded, noTeacher };
}
