import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlarmClock, Check, EyeOff, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { localDateString } from '@/lib/date';
import { BentoCard, BentoTitle, useCalmBento, type BentoTodoItem } from '@/components/dashboard/DesktopBentoBlocks';
import { formatTime12 } from '@/features/reminders/reminders.storage';
import {
  TASKS_CHANGED, addTask, deleteTask, loadTasks, readTicks, registerAutoTodos, restoreTask, tasksForToday, updateTask, writeTick,
  type PersonalTask,
} from '@/features/reminders/tasks.storage';

// The principal's "To do today": live items from the school's queues (approvals,
// cover, today's events) plus her own tasks, which she can add, edit and delete
// here or by voice through the assistant. A task with a time gets a reminder
// (heads-up 5 minutes before, then a popup and a spoken alert).

const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export function countdown(task: PersonalTask, now: number, today: string): { text: string; tone: 'soon' | 'later' | 'late' } | null {
  if (!task.time || task.done) return null;
  const due = new Date(`${task.date}T${task.time}:00`).getTime();
  const mins = Math.round((due - now) / 60_000);
  const at = task.date === today ? formatTime12(task.time) : `${shortDate(task.date)}, ${formatTime12(task.time)}`;
  if (mins < -1) return { text: `${at} · missed`, tone: 'late' };
  if (mins <= 0) return { text: 'Now', tone: 'soon' };
  if (mins <= 60) return { text: `${at} · in ${mins} min`, tone: mins <= 5 ? 'soon' : 'later' };
  const h = Math.floor(mins / 60);
  return { text: task.date === today ? `${at} · in ${h}h ${mins % 60}m` : at, tone: 'later' };
}

export const CHIP: Record<'soon' | 'later' | 'late', string> = {
  soon: 'bg-[#E8590C] text-white animate-pulse',
  later: 'bg-white/80 text-[#1B2A4E]',
  late: 'bg-[#FFE3E3] text-[#C92A2A]',
};

export function TaskForm({
  initial, onSave, onCancel, saveLabel,
}: {
  initial?: { title: string; time?: string };
  onSave: (title: string, time: string) => void;
  onCancel: () => void;
  saveLabel: string;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [time, setTime] = useState(initial?.time ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { ref.current?.focus(); return; }
    onSave(title.trim(), time);
  };
  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === 'Escape' && onCancel()} className="bg-white rounded-2xl p-3 mb-2 shadow-[0_1px_3px_rgba(27,42,78,0.08)]">
      <input
        ref={ref}
        value={title}
        maxLength={200}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="e.g. Call the transport vendor"
        aria-label="Task"
        className="w-full h-10 px-3 rounded-xl border border-[#DEE2E6] text-[15px] text-[#1B2A4E] placeholder:text-[#ADB5BD] focus:outline-none focus:border-[#1B2A4E]/40"
      />
      <div className="flex items-center gap-2 mt-2">
        <label className="flex items-center gap-1.5 text-[13px] text-[#55607A]">
          <AlarmClock className="w-4 h-4" />
          <span className="sr-only">Remind me at</span>
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            aria-label="Remind me at (optional)"
            className="h-9 px-2 rounded-lg border border-[#DEE2E6] text-[14px] text-[#1B2A4E] focus:outline-none focus:border-[#1B2A4E]/40"
          />
        </label>
        {time && (
          <button type="button" onClick={() => setTime('')} className="text-[12px] text-[#55607A] hover:underline cursor-pointer">No reminder</button>
        )}
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onCancel} className="h-9 px-3 rounded-lg text-[14px] font-semibold text-[#55607A] hover:bg-[#F1F3F5] cursor-pointer">Cancel</button>
          <button type="submit" className="h-9 px-4 rounded-lg bg-[#1B2A4E] hover:bg-[#2C4177] text-white text-[14px] font-semibold cursor-pointer">{saveLabel}</button>
        </div>
      </div>
    </form>
  );
}

/** Her own tasks merged with the live queue items, shared by the laptop card and the phone home. */
export function usePrincipalTasks(items: BentoTodoItem[], storageKey: string) {
  const [tasks, setTasks] = useState<PersonalTask[]>(() => loadTasks());
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => readTicks(storageKey));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const today = localDateString(new Date(now));

  // Assistant/voice changes and other tabs land here too.
  useEffect(() => {
    const sync = () => { setTasks(loadTasks()); setTicks(readTicks(storageKey)); };
    sync();
    const onStorage = (e: StorageEvent) => { if (!e.key || e.key.startsWith('schoolos')) sync(); };
    window.addEventListener(TASKS_CHANGED, sync);
    window.addEventListener('storage', onStorage);
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { window.removeEventListener(TASKS_CHANGED, sync); window.removeEventListener('storage', onStorage); window.clearInterval(id); };
  }, [storageKey, today]);

  useEffect(() => { registerAutoTodos(storageKey, items.map((i) => ({ id: i.id, label: i.label }))); }, [items, storageKey]);
  useEffect(() => () => registerAutoTodos(storageKey, []), [storageKey]);

  const mine = useMemo(() => tasksForToday(tasks, today), [tasks, today]);
  const later = tasks.filter((t) => t.date > today && !t.done).length;
  const visibleAuto = items.filter((it) => showHidden || !ticks[`hide:${it.id}`]);
  const hiddenCount = items.filter((it) => ticks[`hide:${it.id}`]).length;
  const left = mine.filter((t) => !t.done).length + items.filter((it) => !ticks[it.id] && !ticks[`hide:${it.id}`]).length;

  const save = (title: string, time: string) => {
    const t = addTask({ title, time: time || undefined });
    setAdding(false);
    toast.success(t.time ? `Added. I'll remind you at ${formatTime12(t.time)}.` : 'Task added');
  };

  const remove = (task: PersonalTask) => {
    deleteTask(task.id);
    toast(`Deleted “${task.title}”`, { action: { label: 'Undo', onClick: () => restoreTask(task) }, duration: 6000 });
  };

  return { ticks, adding, setAdding, editing, setEditing, showHidden, setShowHidden, now, today, mine, later, visibleAuto, hiddenCount, left, save, remove };
}

export function PrincipalTodoCard({ items, storageKey, loading }: { items: BentoTodoItem[]; storageKey: string; loading?: boolean }) {
  const calm = useCalmBento();
  const {
    ticks, adding, setAdding, editing, setEditing, showHidden, setShowHidden, now, today, mine, later, visibleAuto, hiddenCount, left, save, remove,
  } = usePrincipalTasks(items, storageKey);
  const empty = !loading && mine.length === 0 && visibleAuto.length === 0;

  return (
    <BentoCard tone="rose" className="h-full">
      <BentoTitle
        right={
          <div className="flex items-center gap-3">
            <span className="text-[14px] font-medium text-[#55607A]">{loading ? '…' : `${left} left`}</span>
            <button
              type="button"
              onClick={() => { setAdding((v) => !v); setEditing(null); }}
              aria-label={adding ? 'Close new task' : 'Add a task'}
              aria-expanded={adding}
              title="Add a task"
              className={`w-10 h-10 ${calm ? 'rounded-[12px]' : 'rounded-full'} bg-[#1B2A4E] hover:bg-[#2C4177] text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors`}
            >
              {adding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" strokeWidth={2.6} />}
            </button>
          </div>
        }
      >
        To do today
      </BentoTitle>

      {adding && <TaskForm saveLabel="Add" onSave={save} onCancel={() => setAdding(false)} />}

      <ul className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 max-h-[300px]">
        {mine.map((t) => {
          if (editing === t.id) {
            return (
              <li key={t.id} className="py-1">
                <TaskForm
                  initial={{ title: t.title, time: t.time }}
                  saveLabel="Save"
                  onCancel={() => setEditing(null)}
                  onSave={(title, time) => {
                    // Editing a carried-over task with a new time moves it to today.
                    updateTask(t.id, { title, time: time || undefined, ...(time && t.date < today ? { date: today } : {}) });
                    setEditing(null);
                  }}
                />
              </li>
            );
          }
          const chip = countdown(t, now, today);
          return (
            <li key={t.id} className="group flex items-center gap-3 py-3 border-b border-[#1B2A4E]/10 last:border-b-0">
              <TickBox done={!!t.done} label={t.title} onToggle={() => updateTask(t.id, { done: !t.done })} />
              <div className="flex-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setEditing(t.id)}
                  className={`block w-full text-left text-[15px] truncate cursor-pointer ${t.done ? 'line-through text-[#868E96]' : 'text-[#1B2A4E]'}`}
                  title="Edit"
                >
                  {t.title}
                </button>
                {(chip || (t.date < today && !t.done)) && (
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {chip && (
                      <span className={`inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[12px] font-semibold ${CHIP[chip.tone]}`} aria-live="polite">
                        <AlarmClock className="w-3.5 h-3.5" /> {chip.text}
                      </span>
                    )}
                    {t.date < today && !t.done && <span className="text-[12px] text-[#C92A2A]">From {shortDate(t.date)}</span>}
                  </div>
                )}
              </div>
              <span className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                <IconBtn label={`Edit "${t.title}"`} onClick={() => setEditing(t.id)}><Pencil className="w-4 h-4" /></IconBtn>
                <IconBtn label={`Delete "${t.title}"`} onClick={() => remove(t)} danger><Trash2 className="w-4 h-4" /></IconBtn>
              </span>
            </li>
          );
        })}

        {visibleAuto.map((it) => {
          const done = !!ticks[it.id];
          const hidden = !!ticks[`hide:${it.id}`];
          return (
            <li key={it.id} className={`group flex items-center gap-3 py-3 border-b border-[#1B2A4E]/10 last:border-b-0 ${hidden ? 'opacity-50' : ''}`}>
              <TickBox done={done} label={it.label} onToggle={() => writeTick(storageKey, it.id, !done)} />
              <button
                type="button"
                onClick={it.onClick}
                className={`flex-1 min-w-0 text-left text-[15px] truncate cursor-pointer hover:underline ${done ? 'line-through text-[#868E96]' : 'text-[#1B2A4E]'}`}
              >
                {it.label}
              </button>
              {it.note && <span className={`text-[13px] shrink-0 ${calm && it.note === 'Now' && !done ? 'font-bold text-[#A8201A]' : 'text-[#55607A]'}`}>{it.note}</span>}
              <span className="shrink-0 opacity-60 group-hover:opacity-100 focus-within:opacity-100">
                <IconBtn
                  label={hidden ? `Show "${it.label}" again` : `Hide "${it.label}" for today`}
                  onClick={() => writeTick(storageKey, `hide:${it.id}`, !hidden)}
                >
                  {hidden ? <Plus className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </IconBtn>
              </span>
            </li>
          );
        })}

        {empty && (
          <li className="py-8 text-center text-[14px] text-[#55607A]">
            Nothing waiting for you today.
            <button type="button" onClick={() => setAdding(true)} className="block mx-auto mt-2 font-semibold text-[#1B2A4E] hover:underline cursor-pointer">+ Add a task</button>
          </li>
        )}
      </ul>

      {(later > 0 || hiddenCount > 0) && (
        <p className="mt-auto pt-3 text-[13px] text-[#55607A] flex flex-wrap gap-x-3">
          {later > 0 && <span>{later} more on later days</span>}
          {hiddenCount > 0 && (
            <button type="button" onClick={() => setShowHidden((v) => !v)} className="hover:underline cursor-pointer">
              {showHidden ? 'Hide hidden items' : `${hiddenCount} hidden · show`}
            </button>
          )}
        </p>
      )}
    </BentoCard>
  );
}

function TickBox({ done, label, onToggle }: { done: boolean; label: string; onToggle: () => void }) {
  const calm = useCalmBento();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={done ? `Mark "${label}" not done` : `Mark "${label}" done`}
      aria-pressed={done}
      className={`w-[22px] h-[22px] ${calm ? 'rounded-[6px]' : 'rounded-md'} flex items-center justify-center shrink-0 border-2 cursor-pointer transition-colors ${
        done ? `${calm ? 'bg-[#1B2A4E] border-[#1B2A4E]' : 'bg-[#2B8A3E] border-[#2B8A3E]'} text-white` : 'bg-white border-[#ADB5BD] hover:border-[#1B2A4E]'
      }`}
    >
      {done && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
    </button>
  );
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer text-[#55607A] hover:bg-white/80 ${danger ? 'hover:text-[#C92A2A]' : 'hover:text-[#1B2A4E]'}`}
    >
      {children}
    </button>
  );
}
