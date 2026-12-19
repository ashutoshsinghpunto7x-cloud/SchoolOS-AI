import { AlarmClock, Check, X } from 'lucide-react';
import { formatTime12, type Reminder } from '../reminders.storage';

interface ReminderDueModalProps {
  reminders: Reminder[];
  onDismiss: (id: string) => void;
  onSnooze?: (id: string, minutes: number) => void;
  onDone?: (reminder: Reminder) => void;
}

// Stays on screen until each reminder is explicitly dismissed, snoozed or done —
// deliberately not a toast, so a forgotten reminder can't be missed by a passing 8s popup.
export function ReminderDueModal({ reminders, onDismiss, onSnooze, onDone }: ReminderDueModalProps) {
  if (reminders.length === 0) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4" role="alertdialog" aria-label="Reminders due">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100 bg-amber-50">
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center flex-shrink-0">
            <AlarmClock className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div>
            <div className="text-[16px] font-bold text-gray-900">
              {reminders.length > 1 ? `${reminders.length} reminders due` : 'Reminder'}
            </div>
            <div className="text-[13px] text-gray-500">Snooze it, mark it done, or dismiss it</div>
          </div>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
          {reminders.map((r) => (
            <div key={r.id} className="px-5 py-4">
              <p className="text-[16px] font-semibold text-gray-900 break-words">{r.title}</p>
              <p className="text-[13px] text-gray-500">Set for {formatTime12(r.time)}</p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                {onDone && r.taskId && (
                  <button
                    type="button"
                    onClick={() => onDone(r)}
                    className="flex items-center gap-1 h-9 px-3.5 rounded-lg bg-[#2B8A3E] hover:bg-[#237032] text-[13px] font-semibold text-white transition-colors"
                  >
                    <Check className="w-4 h-4" /> Done
                  </button>
                )}
                {onSnooze && [5, 10, 30].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onSnooze(r.id, m)}
                    className="h-9 px-3 rounded-lg bg-amber-100 hover:bg-amber-200 text-[13px] font-semibold text-amber-900 transition-colors"
                  >
                    {m} min
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onDismiss(r.id)}
                  className="ml-auto flex items-center gap-1 h-9 px-3 rounded-lg bg-gray-100 hover:bg-gray-200 text-[13px] font-semibold text-gray-700 transition-colors"
                >
                  <X className="w-4 h-4" /> Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
