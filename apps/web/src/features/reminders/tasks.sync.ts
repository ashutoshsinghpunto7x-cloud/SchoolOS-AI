// Keeps the device's task copy and the server in step: sends the outbox
// (changes made here, even offline), then pulls the server list so edits made
// on the phone show up on the laptop and the other way round.

import { useEffect } from 'react';
import { apiClient } from '@/services/api';
import { loadOutbox, loadTasks, replaceTasks, saveOutbox, setTaskUser, type OutboxOp, type PersonalTask } from './tasks.storage';

const PULL_EVERY_MS = 30_000;

interface ServerTask {
  id: string; title: string; date: string; time?: string; done: boolean; reminderDismissed: boolean; createdAt: string;
}

const fromServer = (t: ServerTask): PersonalTask => ({
  id: t.id, title: t.title, date: t.date, time: t.time, done: t.done || undefined,
  reminderDismissed: t.reminderDismissed || undefined, createdAt: t.createdAt,
});

/** The reminder moment as an absolute instant, worked out in this device's time zone. */
const dueAt = (t: PersonalTask) => (t.time ? new Date(`${t.date}T${t.time}:00`).toISOString() : null);

function status(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}

async function send(op: OutboxOp) {
  if (op.op === 'delete') { await apiClient.delete(`/personal-tasks/${op.id}`); return; }
  const t = op.task;
  await apiClient.put(`/personal-tasks/${op.id}`, {
    title: t.title, date: t.date, time: t.time ?? null, dueAt: dueAt(t), done: !!t.done, reminderDismissed: !!t.reminderDismissed,
  });
}

let running: Promise<void> | null = null;
let again = false;

/** Sends what's waiting, then pulls. Overlapping calls fold into one extra run. */
export function syncTasksNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      // 1) Outbox, oldest first. Stop at the first network/server failure and retry later.
      for (const op of loadOutbox()) {
        try {
          await send(op);
        } catch (err) {
          const code = status(err);
          if (code === undefined || code >= 500 || code === 401 || code === 408 || code === 429) return;
          // 4xx: the server will never take this change (bad data, someone else's id) — drop it.
        }
        // Remove only that exact op: a newer edit made meanwhile stays queued.
        saveOutbox(loadOutbox().filter((o) => o !== op && JSON.stringify(o) !== JSON.stringify(op)));
      }
      // 2) Pull. Anything still waiting in the outbox keeps its local version.
      let list: ServerTask[];
      try {
        const res = await apiClient.get<{ data: ServerTask[] }>('/personal-tasks');
        list = res.data.data;
      } catch { return; }
      const waiting = new Map(loadOutbox().map((o) => [o.id, o]));
      const local = new Map(loadTasks().map((t) => [t.id, t]));
      const merged = list.filter((t) => waiting.get(t.id)?.op !== 'delete').map((t) => {
        const w = waiting.get(t.id);
        return w?.op === 'put' ? w.task : fromServer(t);
      });
      for (const [id, w] of waiting) if (w.op === 'put' && !merged.some((t) => t.id === id)) merged.push(local.get(id) ?? w.task);
      const before = JSON.stringify(loadTasks());
      if (JSON.stringify(merged) !== before) replaceTasks(merged);
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

/** Mount once per signed-in session (ReminderWatcher). `userId` null = signed out / not a task user. */
export function useTaskSync(userId: string | null | undefined) {
  useEffect(() => {
    if (!userId) { setTaskUser(null); return; }
    let timer: number | undefined;
    // A local edit goes up shortly after (several quick edits share one trip).
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void syncTasksNow(), 400); };
    setTaskUser(userId, soon);
    void syncTasksNow();
    const tick = window.setInterval(() => { if (document.visibilityState === 'visible') void syncTasksNow(); }, PULL_EVERY_MS);
    const wake = () => { if (document.visibilityState === 'visible') void syncTasksNow(); };
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      setTaskUser(null);
    };
  }, [userId]);
}
