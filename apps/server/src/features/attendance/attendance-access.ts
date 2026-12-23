import { User } from '../users/user.model';
import { Teacher, ITeacher } from '../teachers/teacher.model';
import { ClassTeacherAssignment } from '../classes/class-teacher.model';
import { PeriodSlot } from '../timetable/timetable.period.model';
import { TimetableSubstitute } from '../timetable/timetable.substitute.model';
import { AttendanceMarker } from './attendance-marker.model';
import type { AuthContext } from '../../lib/auth-context';
import { eq } from '../../lib/mongo-eq';

/**
 * Who may mark a class's attendance on a day. One place, used by the save
 * check, the teacher dashboard, the 9 AM reminder and the principal's
 * remind button, so they can never disagree:
 *  - the class teacher;
 *  - the teacher covering that class's first period that day (attendance is
 *    taken then), who is also told so when the substitution is made;
 *  - a teacher the principal appointed for that class and day.
 */
export type MarkReason = 'class_teacher' | 'first_period_substitute' | 'appointed';

export const classKey = (cls: string, section: string) => `${cls.trim().toLowerCase()}||${section.trim().toLowerCase()}`;

/** School day-of-week for an IST calendar day: 1 = Monday … 7 = Sunday. */
export function schoolDayOfWeek(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export interface SlotLike {
  id: string;
  orderIndex: number;
  isBreak?: boolean;
  slotType?: string;
  daysApplicable?: number[];
}

/**
 * The periods whose substitute takes attendance, best first: a period marked
 * as the attendance slot, then the first teaching period of the day (breaks
 * and lunch skipped). Both are returned because a substitute is assigned per
 * timetable period, and many timetables have no separate attendance slot.
 * Pure, for tests.
 */
export function firstPeriodSlotIds(slots: SlotLike[], dayOfWeek: number): string[] {
  const today = slots
    .filter((s) => !s.daysApplicable?.length || s.daysApplicable.includes(dayOfWeek))
    .sort((a, b) => a.orderIndex - b.orderIndex);
  const out = today.filter((s) => s.slotType === 'attendance').map((s) => s.id);
  const firstTeaching = today.find((s) => !s.isBreak && s.slotType !== 'attendance' && s.slotType !== 'break' && s.slotType !== 'lunch');
  if (firstTeaching) out.push(firstTeaching.id);
  return out;
}

async function firstPeriodIds(schoolId: string, date: string): Promise<string[]> {
  const slots = await PeriodSlot.find({ schoolId, isDeleted: false })
    .select('orderIndex isBreak slotType daysApplicable')
    .lean<Array<{ _id: unknown; orderIndex: number; isBreak?: boolean; slotType?: string; daysApplicable?: number[] }>>();
  return firstPeriodSlotIds(slots.map((s) => ({ ...s, id: String(s._id) })), schoolDayOfWeek(date));
}

const activeAppointments = (schoolId: string, date: string) => ({
  schoolId, dateFrom: { $lte: String(date) }, dateTo: { $gte: String(date) }, revokedAt: { $exists: false },
});

/**
 * The Teacher record behind a login: the address the login uses is the
 * teacher's loginEmail (issued in Teacher Logins) or, for older logins, the
 * contact email. Matching on the contact email alone missed every teacher
 * whose login was issued on a separate address.
 */
export async function teacherForUser(ctx: AuthContext): Promise<(ITeacher & { _id: { toString(): string } }) | null> {
  const user = await User.findById(ctx.userId).select('email').lean<{ email?: string }>();
  const email = user?.email?.trim().toLowerCase();
  if (!email) return null;
  const rx = new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  const found = await Teacher.find({ schoolId: ctx.schoolId, isDeleted: false, $or: [{ loginEmail: rx }, { email: rx }] })
    .lean<Array<ITeacher & { _id: { toString(): string } }>>();
  return found.find((t) => t.loginEmail?.toLowerCase() === email) ?? found[0] ?? null;
}

/** Why this teacher may mark this class on this day, or null when they may not. */
export async function markReason(
  schoolId: string, teacherId: string, cls: string, section: string, date: string,
): Promise<MarkReason | null> {
  const ct = await ClassTeacherAssignment.findOne({ schoolId, class: eq(cls), section: eq(section) }).select('teacherId').lean<{ teacherId: string }>();
  if (ct?.teacherId === teacherId) return 'class_teacher';
  const firstIds = await firstPeriodIds(schoolId, date);
  if (firstIds.length) {
    const sub = await TimetableSubstitute.exists({
      schoolId, class: eq(cls), section: eq(section), substituteTeacherId: eq(teacherId), slotId: { $in: firstIds },
      status: 'active', isDeleted: false, date: new Date(date),
    });
    if (sub) return 'first_period_substitute';
  }
  const appointed = await AttendanceMarker.exists({ ...activeAppointments(schoolId, date), class: eq(cls), section: eq(section), teacherId: eq(teacherId) });
  return appointed ? 'appointed' : null;
}

/** Every class this teacher may mark on this day, and why. */
export async function dutiesForTeacher(
  schoolId: string, teacherId: string, date: string,
): Promise<Array<{ class: string; section: string; reason: MarkReason }>> {
  const firstIds = await firstPeriodIds(schoolId, date);
  const [own, subs, appointed] = await Promise.all([
    ClassTeacherAssignment.find({ schoolId, teacherId }).select('class section').lean<Array<{ class: string; section: string }>>(),
    firstIds.length
      ? TimetableSubstitute.find({ schoolId, substituteTeacherId: teacherId, slotId: { $in: firstIds }, status: 'active', isDeleted: false, date: new Date(date) })
          .select('class section').lean<Array<{ class: string; section: string }>>()
      : [],
    AttendanceMarker.find({ ...activeAppointments(schoolId, date), teacherId }).select('class section').lean<Array<{ class: string; section: string }>>(),
  ]);
  const out = new Map<string, { class: string; section: string; reason: MarkReason }>();
  const add = (rows: Array<{ class: string; section: string }>, reason: MarkReason) => {
    for (const r of rows) if (!out.has(classKey(r.class, r.section))) out.set(classKey(r.class, r.section), { class: r.class, section: r.section, reason });
  };
  add(own, 'class_teacher');
  add(subs, 'first_period_substitute');
  add(appointed, 'appointed');
  return [...out.values()];
}

/** For a day: class key → teachers other than the class teacher who should mark it. */
export type ExtraMarker = { teacherId: string; reason: MarkReason; class: string; section: string };

export async function extraMarkersByClass(schoolId: string, date: string): Promise<Map<string, ExtraMarker[]>> {
  const firstIds = await firstPeriodIds(schoolId, date);
  const [subs, appointed] = await Promise.all([
    firstIds.length
      ? TimetableSubstitute.find({ schoolId, slotId: { $in: firstIds }, status: 'active', isDeleted: false, date: new Date(date), substituteTeacherId: { $exists: true, $ne: '' } })
          .select('class section substituteTeacherId').lean<Array<{ class: string; section: string; substituteTeacherId: string }>>()
      : [],
    AttendanceMarker.find(activeAppointments(schoolId, date)).select('class section teacherId').lean<Array<{ class: string; section: string; teacherId: string }>>(),
  ]);
  const map = new Map<string, ExtraMarker[]>();
  const push = (cls: string, section: string, teacherId: string, reason: MarkReason) => {
    const k = classKey(cls, section);
    const list = map.get(k) ?? [];
    if (!list.some((x) => x.teacherId === teacherId)) list.push({ teacherId, reason, class: cls, section });
    map.set(k, list);
  };
  for (const s of subs) push(s.class, s.section, s.substituteTeacherId, 'first_period_substitute');
  for (const a of appointed) push(a.class, a.section, a.teacherId, 'appointed');
  return map;
}

/** Whether a substitution's period is one where attendance is taken. */
export async function isFirstPeriod(schoolId: string, slotId: string, date: string): Promise<boolean> {
  return (await firstPeriodIds(schoolId, date)).includes(slotId);
}
