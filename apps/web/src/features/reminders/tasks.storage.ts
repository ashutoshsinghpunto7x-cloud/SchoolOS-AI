// Personal to-do tasks (principal's "To do today" card + assistant commands).
// The server is the record (so laptop and phone agree, and it can push a
// reminder when the app is closed); this module keeps a per-user copy on the
// device so the card and the assistant work instantly and offline. Every change
// goes into an outbox that tasks.sync.ts sends up, then the server list is
// pulled back down. A task with a time owns exactly one local reminder
// (`task:<id>`), so the global ReminderWatcher gives the heads-up / popup / voice.

import { localDateString } from '@/lib/date';
import { loadReminders, saveReminders, type Reminder } from './reminders.storage';

export interface PersonalTask {
  id: string;
  title: string;
  /** "YYYY-MM-DD" the task is for. */
  date: string;
  /** "HH:MM" 24h; set when the principal wants to be reminded. */
  time?: string;
  done?: boolean;
  /** Its reminder popup was dismissed on some device: don't ring again anywhere. */
  reminderDismissed?: boolean;
  createdAt: string;
}

export type OutboxOp = { op: 'put'; id: string; task: PersonalTask } | { op: 'delete'; id: string };

export const TASKS_CHANGED = 'schoolos:tasks-changed';
/** Heads-up this many minutes before a task's time. */
export const TASK_LEAD_MINUTES = 5;

const reminderId = (taskId: string) => `task:${taskId}`;

// Per signed-in user, so a shared computer never shows one person's tasks to another.
let userId: string | null = null;
const cacheKey = () => (userId ? `schoolos.tasks:${userId}` : null);
const outboxKey = () => (userId ? `schoolos.tasks.outbox:${userId}` : null);
let onLocalChange: (() => void) | null = null;

/** Called by the sync hook: whose tasks these are, and what to run after a local edit. */
export function setTaskUser(id: string | null, trigger?: () => void) {
  const changed = id !== userId;
  userId = id;
  onLocalChange = trigger ?? null;
  if (changed) { rebuildTaskReminders(loadTasks()); window.dispatchEvent(new Event(TASKS_CHANGED)); }
}

function readJson<T>(key: string | null, fallback: T): T {
  if (!key) return fallback;
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function writeJson(key: string | null, value: unknown) {
  if (!key) return;
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode / full */ }
}

export function loadTasks(): PersonalTask[] {
  return readJson<PersonalTask[]>(cacheKey(), []);
}

export function loadOutbox(): OutboxOp[] {
  return readJson<OutboxOp[]>(outboxKey(), []);
}
export function saveOutbox(ops: OutboxOp[]) {
  writeJson(outboxKey(), ops);
}

/** Replaces the device copy (used by a pull from the server). No outbox entry. */
export function replaceTasks(tasks: PersonalTask[]) {
  writeCache(tasks);
  rebuildTaskReminders(loadTasks());
}

function writeCache(tasks: PersonalTask[]) {
  // Done tasks older than a week are dropped so the list can't grow forever.
  const cutoff = localDateString(new Date(Date.now() - 7 * 86_400_000));
  writeJson(cacheKey(), tasks.filter((t) => !(t.done && t.date < cutoff)));
  window.dispatchEvent(new Event(TASKS_CHANGED));
}

/** A local edit: saved on the device now, queued for the server. The latest change per task wins. */
function commit(tasks: PersonalTask[], op: OutboxOp) {
  writeCache(tasks);
  saveOutbox([...loadOutbox().filter((o) => o.id !== op.id), op]);
  onLocalChange?.();
}

/** Keeps the task's reminder in step with the task (created, moved, dismissed or removed). */
function syncReminder(task: PersonalTask | undefined, taskId: string) {
  const id = reminderId(taskId);
  const reminders = loadReminders();
  const existing = reminders.find((r) => r.id === id);
  const rest = reminders.filter((r) => r.id !== id);
  if (!task || !task.time || task.done) {
    if (existing) saveReminders(rest);
    return;
  }
  const moved = !existing || existing.time !== task.time || existing.date !== task.date;
  const next: Reminder = {
    ...(existing ?? {}),
    id,
    taskId,
    title: task.title,
    date: task.date,
    time: task.time,
    leadMinutes: TASK_LEAD_MINUTES,
    voice: true,
    // A new time fires again from scratch.
    ...(moved ? { firedAt: undefined, warnedAt: undefined, acknowledged: false } : {}),
  };
  // Due within the heads-up window already (e.g. "in 2 minutes"): skip the heads-up, just ring on time.
  if (moved && new Date(`${task.date}T${task.time}:00`).getTime() - Date.now() <= TASK_LEAD_MINUTES * 60_000) {
    next.warnedAt = new Date().toISOString();
  }
  // Dismissed on another device: close it here too.
  if (task.reminderDismissed) next.acknowledged = true;
  const same = existing && JSON.stringify(existing) === JSON.stringify(next);
  if (!same) saveReminders([...rest, next]);
}

/** Every task's reminder from the task list; drops reminders whose task is gone (or isn't this user's). */
function rebuildTaskReminders(tasks: PersonalTask[]) {
  const ids = new Set(tasks.map((t) => reminderId(t.id)));
  const reminders = loadReminders();
  const kept = reminders.filter((r) => !r.taskId || ids.has(r.id));
  if (kept.length !== reminders.length) saveReminders(kept);
  tasks.forEach((t) => syncReminder(t, t.id));
}

export function addTask(input: { title: string; date?: string; time?: string }): PersonalTask {
  if (input.time && typeof Notification !== 'undefined' && Notification.permission === 'default') {
    void Notification.requestPermission();
  }
  const task: PersonalTask = {
    id: crypto.randomUUID(),
    title: input.title.trim().slice(0, 200),
    date: input.date ?? localDateString(),
    time: input.time || undefined,
    createdAt: new Date().toISOString(),
  };
  commit([...loadTasks(), task], { op: 'put', id: task.id, task });
  syncReminder(task, task.id);
  return task;
}

export function updateTask(id: string, patch: Partial<Pick<PersonalTask, 'title' | 'date' | 'time' | 'done' | 'reminderDismissed'>>): PersonalTask | undefined {
  const tasks = loadTasks();
  const at = tasks.findIndex((t) => t.id === id);
  if (at < 0) return undefined;
  const prev = tasks[at];
  const next = { ...prev, ...patch };
  if (patch.title !== undefined) next.title = patch.title.trim().slice(0, 200) || prev.title;
  if ('time' in patch && !patch.time) delete next.time;
  // A new time is a new reminder, even if the old one was dismissed.
  if ((next.time !== prev.time || next.date !== prev.date) && !('reminderDismissed' in patch)) next.reminderDismissed = false;
  tasks[at] = next;
  commit(tasks, { op: 'put', id, task: next });
  syncReminder(next, id);
  return next;
}

export function deleteTask(id: string): PersonalTask | undefined {
  const tasks = loadTasks();
  const gone = tasks.find((t) => t.id === id);
  if (!gone) return undefined;
  commit(tasks.filter((t) => t.id !== id), { op: 'delete', id });
  syncReminder(undefined, id);
  return gone;
}

/** Puts a deleted task back exactly as it was (assistant "undo"). */
export function restoreTask(task: PersonalTask) {
  commit([...loadTasks().filter((t) => t.id !== task.id), task], { op: 'put', id: task.id, task });
  syncReminder(task, task.id);
}

/** Tasks for the "To do today" list: today's, plus anything left undone from earlier days. */
export function tasksForToday(tasks: PersonalTask[], today = localDateString()): PersonalTask[] {
  return tasks
    .filter((t) => t.date === today || (t.date < today && !t.done))
    .sort((a, b) => Number(!!a.done) - Number(!!b.done) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.createdAt.localeCompare(b.createdAt));
}

// ── Live to-dos (approvals, cover, events) ────────────────────────────────────
// The dashboard card registers the live items it is showing so the assistant
// can read them out and tick them ("mark Yash's leave done"). Ticks use the
// same per-day key as the card, so both always agree.

let autoTodos: { storageKey: string; items: { id: string; label: string }[] } | null = null;

const tickKey = (storageKey: string) => `${storageKey}:${localDateString()}`;

export function readTicks(storageKey: string): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(tickKey(storageKey)) ?? '{}') as Record<string, boolean>; } catch { return {}; }
}

export type TickOp = { list: string; date: string; id: string; done: boolean };
const tickOutboxKey = () => (userId ? `schoolos.ticks.outbox:${userId}` : null);
export function loadTickOutbox(): TickOp[] {
  return readJson<TickOp[]>(tickOutboxKey(), []);
}
export function saveTickOutbox(ops: TickOp[]) {
  writeJson(tickOutboxKey(), ops);
}
/** The list keys the card has used today, so the sync knows which ticks to pull. */
const tickLists = new Set<string>();
export function tickListsInUse(): string[] {
  return [...tickLists];
}

/** A tick from this device: kept here at once and queued for the server (so the phone and laptop agree). */
export function writeTick(storageKey: string, id: string, done: boolean) {
  const next = { ...readTicks(storageKey), [id]: done };
  try { localStorage.setItem(tickKey(storageKey), JSON.stringify(next)); } catch { /* private mode */ }
  const date = localDateString();
  tickLists.add(storageKey);
  if (userId) {
    saveTickOutbox([...loadTickOutbox().filter((o) => !(o.list === storageKey && o.date === date && o.id === id)), { list: storageKey, date, id, done }]);
    onLocalChange?.();
  }
  window.dispatchEvent(new Event(TASKS_CHANGED));
}

/** Today's ticks as the server has them; anything still waiting to go up keeps this device's value. */
export function replaceTicks(storageKey: string, date: string, ids: string[]) {
  if (date !== localDateString()) return;
  const next: Record<string, boolean> = Object.fromEntries(ids.map((i) => [i, true]));
  for (const o of loadTickOutbox()) if (o.list === storageKey && o.date === date) next[o.id] = o.done;
  const before = readTicks(storageKey);
  const same = Object.keys({ ...before, ...next }).every((k) => !!before[k] === !!next[k]);
  if (same) return;
  try { localStorage.setItem(tickKey(storageKey), JSON.stringify(next)); } catch { /* private mode */ }
  window.dispatchEvent(new Event(TASKS_CHANGED));
}

export function registerAutoTodos(storageKey: string, items: { id: string; label: string }[]) {
  tickLists.add(storageKey);
  autoTodos = { storageKey, items };
}

export function getAutoTodos(): { id: string; label: string; done: boolean }[] {
  if (!autoTodos) return [];
  const ticks = readTicks(autoTodos.storageKey);
  return autoTodos.items.map((it) => ({ ...it, done: !!ticks[it.id] }));
}

export function tickAutoTodo(id: string, done: boolean) {
  if (autoTodos) writeTick(autoTodos.storageKey, id, done);
}
