import { Teacher } from '../teachers/teacher.model';
import { User } from '../users/user.model';

/** Academic plans key teachers by login (User) id; older ones by Teacher id. Resolve both. */
export async function planTeacherNames(schoolId: string, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)].filter((id) => /^[a-f\d]{24}$/i.test(id));
  const [teachers, users] = await Promise.all([
    Teacher.find({ _id: { $in: unique }, schoolId }).select('fullName').lean<{ _id: unknown; fullName: string }[]>(),
    User.find({ _id: { $in: unique }, schoolId }).select('firstName lastName').lean<{ _id: unknown; firstName?: string; lastName?: string }[]>(),
  ]);
  const names = new Map(users.map((u) => [String(u._id), `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));
  for (const t of teachers) names.set(String(t._id), t.fullName);
  return names;
}
