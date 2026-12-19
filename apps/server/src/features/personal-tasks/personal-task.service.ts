import { z } from 'zod';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import type { AuthContext } from '../../lib/auth-context';
import { PersonalTask, type IPersonalTask } from './personal-task.model';

export const TASK_LEAD_MINUTES = 5;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const upsertSchema = z.object({
  title: z.string().trim().min(1).max(200),
  date: z.string().regex(DATE),
  time: z.string().regex(TIME).nullish(),
  dueAt: z.string().datetime({ offset: true }).nullish(),
  done: z.boolean().optional(),
  reminderDismissed: z.boolean().optional(),
});
export type UpsertTaskInput = z.infer<typeof upsertSchema>;

const ID = /^[A-Za-z0-9-]{8,64}$/;

/** What a device gets back: no push bookkeeping. */
export function toDto(t: IPersonalTask) {
  return {
    id: t._id,
    title: t.title,
    date: t.date,
    time: t.time ?? undefined,
    done: !!t.done,
    reminderDismissed: !!t.reminderDismissed,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

function daysAgo(n: number): string {
  const d = new Date(Date.now() - n * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export const personalTaskService = {
  /** Last two weeks, plus anything older that's still open (it carries over). */
  async list(ctx: AuthContext) {
    const rows = await PersonalTask.find({
      userId: ctx.userId, schoolId: ctx.schoolId,
      $or: [{ date: { $gte: daysAgo(14) } }, { done: false }],
    }).sort({ date: 1, time: 1 }).limit(500).lean<IPersonalTask[]>();
    return rows.map(toDto);
  },

  /** Create or replace by the device-made id. Only the owner can touch it. */
  async upsert(id: string, raw: unknown, ctx: AuthContext) {
    if (!ID.test(id)) throw new ValidationError('Invalid task id');
    const input = upsertSchema.parse(raw);
    const existing = await PersonalTask.findById(id).lean<IPersonalTask | null>();
    if (existing && (existing.userId !== ctx.userId || existing.schoolId !== ctx.schoolId)) {
      throw new NotFoundError('Task');
    }
    const time = input.time || undefined;
    const dueAt = time && input.dueAt ? new Date(input.dueAt) : undefined;
    const moved = !existing || existing.time !== time || existing.date !== input.date
      || (existing.dueAt?.getTime() ?? null) !== (dueAt?.getTime() ?? null);
    const set: Record<string, unknown> = {
      title: input.title, date: input.date, done: input.done ?? existing?.done ?? false,
      // A new time (edit, snooze) rings again even if the old one was dismissed.
      reminderDismissed: moved ? false : input.reminderDismissed ?? existing?.reminderDismissed ?? false,
    };
    const unset: Record<string, ''> = {};
    if (time && dueAt) { set.time = time; set.dueAt = dueAt; } else { unset.time = ''; unset.dueAt = ''; }
    if (moved) {
      unset.pushedAt = '';
      // Set for "in 2 minutes": no heads-up, just ring on time.
      if (dueAt && dueAt.getTime() - Date.now() <= TASK_LEAD_MINUTES * 60_000) set.headsUpPushedAt = new Date();
      else unset.headsUpPushedAt = '';
    }
    const doc = await PersonalTask.findOneAndUpdate(
      { _id: id },
      { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $setOnInsert: { _id: id, userId: ctx.userId, schoolId: ctx.schoolId } },
      { upsert: true, new: true, lean: true },
    );
    return toDto(doc as unknown as IPersonalTask);
  },

  async remove(id: string, ctx: AuthContext) {
    await PersonalTask.deleteOne({ _id: id, userId: ctx.userId, schoolId: ctx.schoolId });
  },
};
