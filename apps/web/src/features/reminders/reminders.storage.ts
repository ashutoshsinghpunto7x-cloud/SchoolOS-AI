// In-app reminders — persisted client-side (localStorage).
// No backend/push infrastructure: this fires while the tab is open (even in a
// background tab), via an in-app popup plus a native browser Notification if
// permission was granted. It will NOT fire if the browser itself is fully
// closed or the device is off — that requires a service worker + push server,
// which was explicitly out of scope for this pass.

import { localDateString } from '@/lib/date';

export interface Reminder {
  id: string;
  title: string;
  time: string; // "HH:MM", 24h
  /** "YYYY-MM-DD". Missing on reminders saved before dates existed: those mean "today". */
  date?: string;
  firedAt?: string; // ISO — set once first detected due (fires the toast/notification once)
  /** Set only when the user explicitly dismisses the due-reminder popup — until
   *  then, the popup keeps reappearing so a forgotten reminder can't be missed. */
  acknowledged?: boolean;
  /** Minutes before `time` to give a heads-up (0/undefined = none). */
  leadMinutes?: number;
  warnedAt?: string;
  /** Read the reminder out loud when it comes up. */
  voice?: boolean;
  /** The to-do task this reminder belongs to, if any. */
  taskId?: string;
}

const KEY = 'schoolos.reminders';
export const REMINDERS_CHANGED = 'schoolos:reminders-changed';

export function loadReminders(): Reminder[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Reminder[]) : [];
  } catch {
    return [];
  }
}

export function saveReminders(reminders: Reminder[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(reminders)); } catch { /* private mode / full */ }
  window.dispatchEvent(new Event(REMINDERS_CHANGED));
}

export function acknowledgeReminder(id: string): void {
  const reminders = loadReminders();
  const target = reminders.find((r) => r.id === id);
  if (target) {
    target.acknowledged = true;
    saveReminders(reminders);
  }
}

/** Pushes a reminder `minutes` from now and lets it fire again. */
export function snoozeReminder(id: string, minutes: number): Reminder | undefined {
  const reminders = loadReminders();
  const target = reminders.find((r) => r.id === id);
  if (!target) return undefined;
  const at = new Date(Date.now() + minutes * 60_000);
  target.date = localDateString(at);
  target.time = hm(at);
  target.firedAt = undefined;
  target.warnedAt = new Date().toISOString(); // no second heads-up for a snooze
  target.acknowledged = false;
  saveReminders(reminders);
  return target;
}

export const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** When the reminder is due, as a Date in local time. */
export function reminderDueAt(r: Pick<Reminder, 'date' | 'time'>, today = localDateString()): Date {
  return new Date(`${r.date ?? today}T${r.time}:00`);
}

/** "3:30 pm" */
export function formatTime12(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * Says `text` aloud with a natural Indian-English voice if the browser has one.
 * Silent no-op where speech isn't available.
 */
export function speakAloud(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const utter = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const voice = voices.find((v) => v.lang === 'en-IN') ?? voices.find((v) => v.lang.startsWith('en'));
    if (voice) utter.voice = voice;
    utter.lang = voice?.lang ?? 'en-IN';
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch { /* speech can throw on some browsers; the popup already covers it */ }
}
