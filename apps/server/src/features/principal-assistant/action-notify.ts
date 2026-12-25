import { AuthContext } from '../../lib/auth-context';
import { notificationService } from '../notifications/notification.service';
import { Teacher } from '../teachers/teacher.model';
import { linkTeachersToUsers } from '../teachers/teacher-user-link';
import { ISchoolEvent } from '../events/event.model';
import { ITimetableEntry } from '../timetable/timetable.model';

// ── AI action notification fan-out ────────────────────────────────────────────
// Three notification/WhatsApp stacks exist in this repo. AI actions deliberately
// target only two: features/notifications/ (in-app + push — already wired into
// leave-requests, timetable, student-change-requests) and, if a WhatsApp/email
// channel is requested, features/communication/ (singular, has the bulk-send
// precedent in fee-notification.service.ts). features/communications/ (plural,
// Twilio-based) and integrations/providers/communication/ are legacy/parallel —
// do not wire new AI actions into them without an explicit decision to consolidate.

/** Every teacher of the school (the teacher list used on screens stops at 100). */
export async function allTeacherIds(schoolId: string): Promise<string[]> {
  return (await Teacher.find({ schoolId, isDeleted: false }).select('_id').lean<{ _id: unknown }[]>()).map((t) => String(t._id));
}

/** How many teachers a notice really reaches: only those with an app login get it. */
export async function teachersReached(schoolId: string): Promise<{ reached: number; noLogin: number }> {
  const teachers = await Teacher.find({ schoolId, isDeleted: false });
  const users = await linkTeachersToUsers(teachers, schoolId);
  const reached = teachers.filter((t) => users.get(String(t._id))?.role === 'teacher').length;
  return { reached, noLogin: teachers.length - reached };
}

/** Sends to people one after another. One person failing must not stop the rest, or make a second try send everyone else a copy. */
export async function sendToEach<T>(people: T[], send: (person: T) => Promise<unknown>): Promise<{ sent: number; missed: number }> {
  let sent = 0;
  let lastError: unknown;
  for (const person of people) {
    try { await send(person); sent += 1; } catch (err) { lastError = err; }
  }
  if (!sent && lastError) throw lastError;
  return { sent, missed: people.length - sent };
}
export const missedNote = (missed: number | undefined) => (missed ? ` ${missed} could not be reached.` : '');

export async function notifyStaffMeetingCreated(
  event: ISchoolEvent,
  audience: ('all' | 'teachers' | 'staff')[],
  notifyChannels: ('app' | 'whatsapp' | 'email')[],
  ctx: AuthContext,
): Promise<number> {
  if (!audience.some((a) => a === 'teachers' || a === 'staff' || a === 'all')) return 0;
  if (!notifyChannels.includes('app')) return 0;

  const teacherIds = await allTeacherIds(ctx.schoolId);
  if (!teacherIds.length) return 0;

  const result = await notificationService.sendToTeachers(
    {
      teacherIds,
      type: 'message',
      title: `New meeting: ${event.title}`,
      body: `${event.startDate.toISOString().slice(0, 10)} at ${event.startTime ?? ''}${
        event.location ? ` — ${event.location}` : ''
      }`,
      payload: { eventId: String(event._id) },
      priority: 'normal',
    },
    ctx,
  );

  // WhatsApp/email fan-out via features/communication/ is Phase 2 — the
  // notifyChannels field is captured on the event/preview today so the UI
  // already reflects intent, but the actual bulk-send wiring isn't built yet.

  return result.sent;
}

export async function notifyTimetableMoved(
  data: {
    class: string;
    section: string;
    dayName: string;
    fromSlotName: string;
    toSlotName: string;
    sourceEntry: ITimetableEntry;
    bumpedEntry?: ITimetableEntry;
  },
  ctx: AuthContext,
): Promise<number> {
  const teacherIds = [...new Set([data.sourceEntry.teacherId, data.bumpedEntry?.teacherId].filter((id): id is string => !!id))];
  if (!teacherIds.length) return 0;

  const body =
    `${data.sourceEntry.subjectName} moved from ${data.fromSlotName} to ${data.toSlotName} on ${data.dayName}` +
    (data.bumpedEntry ? `. ${data.bumpedEntry.subjectName} moved into ${data.fromSlotName}.` : '.');

  const result = await notificationService.sendToTeachers(
    {
      teacherIds,
      type: 'message',
      title: `Timetable change: Class ${data.class}-${data.section}`,
      body,
      payload: { class: data.class, section: data.section },
      priority: 'normal',
    },
    ctx,
  );

  return result.sent;
}
