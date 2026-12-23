import mongoose from 'mongoose';
import { Teacher } from '../teachers/teacher.model';
import { User } from '../users/user.model';
import { teacherLoginCandidates, pickLinkedUser } from '../teachers/teacher-user-link';
import { Timetable } from '../timetable/timetable.model';
import { AcademicPlan, IAcademicPlan } from './academic-plan.model';
import { isoDate } from './academic-plan.util';
import { logger } from '../../lib/logger';

// A plan belongs to its class + section + subject + academic year, NOT to a
// teacher. `plan.teacherId` is only the *currently assigned* teacher (a label
// used for alerts and display). When the timetable says someone else now
// teaches that class/subject, the plan is handed over to them with every tick,
// edit and carry-forward intact — nothing is copied, regenerated or lost.

export interface TeachingScope { class: string; section: string; subject: string }

const scopeKey = (cls: string, section: string | undefined, subject: string) =>
  `${cls}|${section ?? ''}|${subject}`;

/** Published timetables only — a draft must never move a plan between people. */
async function loadPublishedTimetables(schoolId: string) {
  return Timetable.find({ schoolId, isDeleted: false, status: 'published' })
    .select('class section entries.teacherId entries.subjectName')
    .lean<{ class: string; section: string; entries: { teacherId?: string; subjectName: string }[] }[]>();
}

/** Teacher._id → User._id (the two collections link only through email). */
async function teacherToUserMap(schoolId: string): Promise<Map<string, string>> {
  const teachers = await Teacher.find({ schoolId, isDeleted: false }).select('email loginEmail').lean() as
    unknown as { _id: unknown; email?: string; loginEmail?: string }[];
  const emails = [...new Set(teachers.flatMap(teacherLoginCandidates))];
  if (emails.length === 0) return new Map();
  const users = await User.find({ schoolId, email: { $in: emails } }).select('_id email').lean() as
    unknown as { _id: unknown; email: string }[];
  const userByEmail = new Map(users.map((u) => [u.email.toLowerCase(), String(u._id)]));
  const map = new Map<string, string>();
  for (const t of teachers) {
    const userId = pickLinkedUser(t, userByEmail);
    if (userId) map.set(String(t._id), userId);
  }
  return map;
}

/** Every (class, section, subject) this user is timetabled for. */
export async function getTeachingScopes(schoolId: string, userId: string): Promise<TeachingScope[]> {
  const [timetables, teacherToUser] = await Promise.all([loadPublishedTimetables(schoolId), teacherToUserMap(schoolId)]);
  const mine = new Set<string>();
  for (const [teacherId, uid] of teacherToUser) if (uid === userId) mine.add(teacherId);
  if (mine.size === 0) return [];

  const seen = new Map<string, TeachingScope>();
  for (const tt of timetables) {
    for (const e of tt.entries) {
      if (e.teacherId && mine.has(e.teacherId)) {
        seen.set(scopeKey(tt.class, tt.section, e.subjectName), { class: tt.class, section: tt.section, subject: e.subjectName });
      }
    }
  }
  return [...seen.values()];
}

/** Mongo filter matching plans for any of the given scopes. A plan saved with
 *  no section covers every section of that class; matching ignores section
 *  otherwise only when the plan has none. */
export function plansFilterForScopes(schoolId: string, scopes: TeachingScope[]): Record<string, unknown> {
  if (scopes.length === 0) return { schoolId, _id: { $in: [] } };
  return {
    schoolId,
    $or: scopes.map((s) => ({
      class: s.class, subject: s.subject,
      $or: [{ section: s.section }, { section: { $exists: false } }, { section: null }, { section: '' }],
    })),
  };
}

const lastReassignRun = new Map<string, number>();
const THROTTLE_MS = 60_000;

/**
 * Hands every live plan whose assigned teacher no longer teaches it (per the
 * published timetable) to the teacher who now does. Safe by construction:
 *  - only plans with future days are considered (finished years are left alone);
 *  - a plan is only moved when its current owner is NOT among the class's
 *    timetabled teachers, so co-teachers never take a plan from each other;
 *  - no timetabled teacher → the plan stays as-is (principal sees it as unassigned);
 *  - the update is guarded on the old teacherId, so a concurrent handover can't double-apply;
 *  - `version` and `days` are never touched, so the assistant's optimistic lock is unaffected.
 */
export async function reassignOrphanedPlans(schoolId: string, opts: { force?: boolean } = {}): Promise<number> {
  const last = lastReassignRun.get(schoolId) ?? 0;
  if (!opts.force && Date.now() - last < THROTTLE_MS) return 0;
  lastReassignRun.set(schoolId, Date.now());

  const [plans, timetables, teacherToUser] = await Promise.all([
    AcademicPlan.find({ schoolId }).select('teacherId class section subject days.date').lean<Pick<IAcademicPlan, '_id' | 'teacherId' | 'class' | 'section' | 'subject' | 'days'>[]>(),
    loadPublishedTimetables(schoolId),
    teacherToUserMap(schoolId),
  ]);
  if (plans.length === 0) return 0;

  // scope → set of User ids currently timetabled for it
  const assignees = new Map<string, Set<string>>();
  for (const tt of timetables) {
    for (const e of tt.entries) {
      const uid = e.teacherId ? teacherToUser.get(e.teacherId) : undefined;
      if (!uid) continue;
      const key = scopeKey(tt.class, tt.section, e.subjectName);
      const set = assignees.get(key) ?? new Set<string>();
      set.add(uid);
      assignees.set(key, set);
    }
  }

  const todayKey = isoDate(new Date());
  const names = new Map<string, string>();
  let moved = 0;

  for (const plan of plans) {
    const lastDay = plan.days.reduce((max, d) => { const k = isoDate(new Date(d.date)); return k > max ? k : max; }, '');
    if (!lastDay || lastDay < todayKey) continue;

    // Candidate owners: exact section, or any section of the class when the plan has none.
    const candidates = new Set<string>();
    for (const [key, set] of assignees) {
      const [cls, section, subject] = key.split('|');
      if (cls !== plan.class || subject !== plan.subject) continue;
      if (plan.section && plan.section !== section) continue;
      for (const uid of set) candidates.add(uid);
    }
    if (candidates.size === 0 || candidates.has(plan.teacherId)) continue;

    const newOwner = [...candidates].sort()[0];
    // A departed teacher's account may be deleted, or the stored id may not even be a valid ObjectId —
    // neither may ever stop the handover, so the name falls back to a generic label.
    const nameOf = async (uid: string) => {
      if (!names.has(uid)) {
        let label = 'a previous teacher';
        try {
          if (mongoose.isValidObjectId(uid)) {
            const u = await User.findById(uid).select('displayName email').lean() as { displayName?: string; email?: string } | null;
            label = u?.displayName ?? u?.email ?? label;
          }
        } catch { /* keep generic label */ }
        names.set(uid, label);
      }
      return names.get(uid) as string;
    };

    try {
    const res = await AcademicPlan.updateOne(
      { _id: plan._id, schoolId, teacherId: plan.teacherId },
      {
        $set: { teacherId: newOwner },
        $push: {
          history: {
            version: 0, changedBy: 'System', changedAt: new Date(),
            reason: `Plan handed over from ${await nameOf(plan.teacherId)} to ${await nameOf(newOwner)} (timetable changed)`,
          },
        },
      },
    );
    if (res.modifiedCount > 0) {
      moved += 1;
      logger.info('[PlanOwnership] Plan handed over', { schoolId, planId: String(plan._id), from: plan.teacherId, to: newOwner });
    }
    } catch (err) {
      // One plan failing must never block the request or the other plans.
      logger.error('[PlanOwnership] Handover failed for a plan', { schoolId, planId: String(plan._id), err });
    }
  }
  return moved;
}
