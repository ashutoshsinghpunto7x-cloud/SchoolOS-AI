import cron from 'node-cron';
import { logger } from '../../lib/logger';
import { withLeaderLock } from '../../lib/redis-lock';
import { sendPushToUsers } from '../notifications/push.sender';
import { PersonalTask, type IPersonalTask } from './personal-task.model';
import { TASK_LEAD_MINUTES } from './personal-task.service';

// Phone/desktop push for personal task reminders, so they arrive even when
// the app is closed. The open app still shows its own popup and speaks; the
// push carries the same tag so the OS shows one notification, not two.

/** A reminder more than this late (server was down) is dropped, not sent hours later. */
const MAX_LATE_MS = 30 * 60_000;
const LOCK_KEY = 'locks:personal-task-reminders';

function fmt(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'pm' : 'am'}`;
}

export async function runPersonalTaskReminders(now = new Date()): Promise<{ headsUp: number; due: number }> {
  const open = { done: false, reminderDismissed: false };
  const leadEdge = new Date(now.getTime() + TASK_LEAD_MINUTES * 60_000);

  const soon = await PersonalTask.find({
    ...open, dueAt: { $gt: now, $lte: leadEdge }, headsUpPushedAt: { $exists: false },
  }).limit(500).lean<IPersonalTask[]>();
  for (const t of soon) {
    // Claim it first so a second instance / overlapping run can't double-send.
    const claimed = await PersonalTask.updateOne({ _id: t._id, headsUpPushedAt: { $exists: false } }, { $set: { headsUpPushedAt: now } });
    if (!claimed.modifiedCount) continue;
    const mins = Math.max(1, Math.round((t.dueAt!.getTime() - now.getTime()) / 60_000));
    await sendPushToUsers({
      userIds: [t.userId], title: `Coming up: ${t.title}`, body: `At ${fmt(t.time!)} · in ${mins} min`,
      data: { kind: 'task_reminder', taskId: t._id, path: '/', tag: `task:${t._id}:soon` }, priority: 'high', tag: `task:${t._id}:soon`,
    });
  }

  const due = await PersonalTask.find({
    ...open, dueAt: { $lte: now, $gte: new Date(now.getTime() - MAX_LATE_MS) }, pushedAt: { $exists: false },
  }).limit(500).lean<IPersonalTask[]>();
  for (const t of due) {
    const claimed = await PersonalTask.updateOne({ _id: t._id, pushedAt: { $exists: false } }, { $set: { pushedAt: now } });
    if (!claimed.modifiedCount) continue;
    await sendPushToUsers({
      userIds: [t.userId], title: `Reminder: ${t.title}`, body: `Set for ${fmt(t.time!)}`,
      data: { kind: 'task_reminder', taskId: t._id, path: '/', tag: `task:${t._id}` }, priority: 'high', tag: `task:${t._id}`,
    });
  }
  return { headsUp: soon.length, due: due.length };
}

/** Every minute. Registered in server.ts only. */
export function startPersonalTaskReminderScheduler(): void {
  cron.schedule('* * * * *', () => {
    withLeaderLock(LOCK_KEY, 50, async () => { await runPersonalTaskReminders(); })
      .catch((err) => logger.error('[PersonalTaskReminders] run failed', { err }));
  });
  logger.info('[PersonalTaskReminders] Scheduler registered (every minute)');
}
