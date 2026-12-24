import { z } from 'zod';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import type { AuthContext } from '../../lib/auth-context';
import { PersonalTask, type IPersonalTask } from './personal-task.model';
import { TodoTick, type ITodoTick } from './todo-tick.model';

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

const LIST = /^[A-Za-z0-9:._-]{1,60}$/;
const TICK_ID = /^[A-Za-z0-9:._-]{1,120}$/;
const MAX_TICKS = 200;
/** Ticks are only for "today", so a few days is plenty. */
const TICK_TTL_DAYS = 3;

export const tickSchema = z.object({
  list: z.string().regex(LIST),
  date: z.string().regex(DATE),
  id: z.string().regex(TICK_ID),
  done: z.boolean(),
});

const tickDocId = (ctx: AuthContext, list: string, date: string) => `${ctx.schoolId}|${ctx.userId}|${list}|${date}`;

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

  /** The live to-dos this user ticked or hid on that day. */
  async ticks(rawList: unknown, rawDate: unknown, ctx: AuthContext) {
    const list = String(rawList ?? '');
    const date = String(rawDate ?? '');
    if (!LIST.test(list) || !DATE.test(date)) throw new ValidationError('Invalid list or date');
    const doc = await TodoTick.findById(tickDocId(ctx, list, date)).lean<ITodoTick | null>();
    return { list, date, ids: doc?.ids ?? [] };
  },

  /** Ticks (done: true) or unticks one live to-do for that day. */
  async setTick(raw: unknown, ctx: AuthContext) {
    const input = tickSchema.parse(raw);
    const _id = tickDocId(ctx, input.list, input.date);
    const expiresAt = new Date(Date.parse(`${input.date}T00:00:00Z`) + TICK_TTL_DAYS * 86_400_000);
    const update = input.done ? { $addToSet: { ids: input.id } } : { $pull: { ids: input.id } };
    const doc = await TodoTick.findOneAndUpdate(
      { _id },
      { ...update, $set: { expiresAt }, $setOnInsert: { _id, schoolId: ctx.schoolId, userId: ctx.userId, list: input.list, date: input.date } },
      { upsert: true, new: true, lean: true },
    ) as unknown as ITodoTick;
    if (doc.ids.length > MAX_TICKS) {
      await TodoTick.updateOne({ _id }, { $set: { ids: doc.ids.slice(-MAX_TICKS) } });
    }
    return { list: input.list, date: input.date, ids: doc.ids.slice(-MAX_TICKS) };
  },

  async remove(id: string, ctx: AuthContext) {
    await PersonalTask.deleteOne({ _id: id, userId: ctx.userId, schoolId: ctx.schoolId });
  },
};
