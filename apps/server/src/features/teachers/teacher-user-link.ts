import type { IUser } from '../users/user.model';
import { userRepository } from '../users/user.repository';

/**
 * Teacher record ↔ login account.
 *
 * The two collections are joined by address, not by id. The login address is
 * `Teacher.loginEmail` (issued by the admin in Teacher Logins); older logins
 * created before that field existed used the teacher's contact `email`. So:
 * loginEmail first, contact email as the fallback — the same rule the
 * Teacher Logins screen uses to show "has login".
 *
 * Matching only on the contact email (as several callers did) silently
 * missed every teacher whose login was issued on a school address, so they
 * got no reminders or notifications.
 */
export interface TeacherAddressLike {
  _id: unknown;
  email?: string | null;
  loginEmail?: string | null;
}

const norm = (e?: string | null): string | undefined => {
  const v = e?.trim().toLowerCase();
  return v ? v : undefined;
};

/** Every address that could be this teacher's login, best first. */
export function teacherLoginCandidates(t: TeacherAddressLike): string[] {
  const out: string[] = [];
  for (const e of [norm(t.loginEmail), norm(t.email)]) if (e && !out.includes(e)) out.push(e);
  return out;
}

/** Picks the linked user from a lowercase-email → user map. */
export function pickLinkedUser<U>(t: TeacherAddressLike, byEmail: Map<string, U>): U | undefined {
  for (const e of teacherLoginCandidates(t)) {
    const u = byEmail.get(e);
    if (u) return u;
  }
  return undefined;
}

/**
 * Teacher._id → their login User in this school (one query for the whole
 * list). Teachers with no matching login are simply absent from the map.
 */
export async function linkTeachersToUsers(
  teachers: TeacherAddressLike[],
  schoolId: string,
): Promise<Map<string, IUser>> {
  const emails = [...new Set(teachers.flatMap(teacherLoginCandidates))];
  if (!emails.length) return new Map();
  const users = (await userRepository.findByEmails(emails)).filter((u) => u.schoolId === schoolId);
  const byEmail = new Map(users.map((u) => [u.email.toLowerCase(), u]));
  const map = new Map<string, IUser>();
  for (const t of teachers) {
    const u = pickLinkedUser(t, byEmail);
    if (u) map.set(String(t._id), u);
  }
  return map;
}
