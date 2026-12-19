import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { localDateString } from '@/lib/date';
import { useAuth } from '@/features/auth/hooks/useAuth';
import {
  loadReminders, saveReminders, acknowledgeReminder, snoozeReminder, reminderDueAt, formatTime12, speakAloud,
  REMINDERS_CHANGED, type Reminder,
} from '../reminders.storage';
import { updateTask } from '../tasks.storage';
import { useTaskSync } from '../tasks.sync';
import { ReminderDueModal } from './ReminderDueModal';

const CHECK_INTERVAL_MS = 10_000;

/** How the spoken alert addresses the person. */
function salutation(role?: string): string {
  return role === 'principal' ? "Ma'am" : '';
}

/** Roles with the personal to-do list (card and/or assistant commands). */
const TASK_ROLES = new Set(['principal', 'incharge', 'admin']);

// `tag` matches the server push for the same reminder, so the OS shows one notification, not two.
function notify(title: string, body: string, tag?: string) {
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, ...(tag ? { tag } : {}) });
    } catch {
      // Notification API can throw in some contexts (e.g. insecure origin) — the popup already covers it.
    }
  }
}

// Renders the due-reminders modal — mounted once (in AppLayout) so reminders
// keep firing regardless of whether the clock's reminder panel is open or
// closed. A reminder stays in `dueReminders` (and the modal stays visible)
// until the user explicitly dismisses, snoozes or completes it.
export function ReminderWatcher() {
  const { user } = useAuth();
  const role = user?.role;
  useTaskSync(user && role && TASK_ROLES.has(role) ? user.userId : null);
  const [dueReminders, setDueReminders] = useState<Reminder[]>([]);

  const check = useCallback(() => {
    const reminders = loadReminders();
    const now = Date.now();
    const today = localDateString();
    const sir = salutation(role);
    const lead = (text: string) => (sir ? `${sir}, ${text}` : text.charAt(0).toUpperCase() + text.slice(1));
    let changed = false;

    for (const r of reminders) {
      if (r.acknowledged || r.firedAt || r.warnedAt || !r.leadMinutes) continue;
      const due = reminderDueAt(r, today).getTime();
      const minsLeft = Math.round((due - now) / 60_000);
      if (minsLeft > 0 && minsLeft <= r.leadMinutes) {
        r.warnedAt = new Date().toISOString();
        changed = true;
        const text = `${r.title} is coming up in ${minsLeft} minute${minsLeft === 1 ? '' : 's'}, at ${formatTime12(r.time)}.`;
        toast(r.title, { description: `Coming up at ${formatTime12(r.time)} · in ${minsLeft} min`, duration: 15_000 });
        notify(`Coming up: ${r.title}`, `At ${formatTime12(r.time)} · in ${minsLeft} min`, r.taskId ? `task:${r.taskId}:soon` : undefined);
        if (r.voice) speakAloud(lead(`your task, ${text}`));
      }
    }

    const due = reminders.filter((r) => !r.acknowledged && reminderDueAt(r, today).getTime() <= now);
    for (const r of due) {
      if (r.firedAt) continue;
      r.firedAt = new Date().toISOString();
      changed = true;
      // Fired late (tab was closed): say so instead of pretending it's on time.
      const lateMins = Math.round((now - reminderDueAt(r, today).getTime()) / 60_000);
      toast(r.title, { description: lateMins > 2 ? `Reminder — was due at ${formatTime12(r.time)}` : 'Reminder', duration: 8000 });
      notify(r.taskId ? `Reminder: ${r.title}` : r.title, r.taskId ? `Set for ${formatTime12(r.time)}` : 'SchoolOS reminder', r.taskId ? `task:${r.taskId}` : undefined);
      if (r.voice) speakAloud(lead(lateMins > 2 ? `you had ${r.title} at ${formatTime12(r.time)}.` : `it's time for ${r.title}.`));
    }

    if (changed) saveReminders(reminders);
    setDueReminders(due);
  }, [role]);

  useEffect(() => {
    check();
    const id = setInterval(check, CHECK_INTERVAL_MS);
    // A reminder set for "in 1 minute" or just snoozed shouldn't wait for the next tick.
    const onChange = () => window.setTimeout(check, 50);
    window.addEventListener(REMINDERS_CHANGED, onChange);
    return () => { clearInterval(id); window.removeEventListener(REMINDERS_CHANGED, onChange); };
  }, [check]);

  const handleDismiss = (id: string) => {
    const r = dueReminders.find((x) => x.id === id);
    if (r?.taskId) updateTask(r.taskId, { reminderDismissed: true }); // closes it on her other devices too
    acknowledgeReminder(id);
    setDueReminders((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSnooze = (id: string, minutes: number) => {
    const due = dueReminders.find((x) => x.id === id);
    if (due?.taskId) {
      // A task's snooze moves the task's time, so every device (and the phone push) follows.
      const at = new Date(Date.now() + minutes * 60_000);
      const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
      updateTask(due.taskId, { date: localDateString(at), time });
      setDueReminders((prev) => prev.filter((x) => x.id !== id));
      toast.success(`Snoozed — I'll remind you again at ${formatTime12(time)}`);
      return;
    }
    const r = snoozeReminder(id, minutes);
    setDueReminders((prev) => prev.filter((x) => x.id !== id));
    if (r) toast.success(`Snoozed — I'll remind you again at ${formatTime12(r.time)}`);
  };

  const handleDone = (r: Reminder) => {
    if (r.taskId) updateTask(r.taskId, { done: true }); // also removes its reminder
    else acknowledgeReminder(r.id);
    setDueReminders((prev) => prev.filter((x) => x.id !== r.id));
  };

  return <ReminderDueModal reminders={dueReminders} onDismiss={handleDismiss} onSnooze={handleSnooze} onDone={handleDone} />;
}
