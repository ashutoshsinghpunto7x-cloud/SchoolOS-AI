import { useMemo, useState, type ReactNode } from 'react';
import { AlarmClock, Check, Clock, EyeOff, Info, Loader2, Menu, Mic, Moon, Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import type { StaffPresenceEntry } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { StaffAvatar } from '@/components/avatars/StaffAvatarCatalog';
import { AUDIENCE_LABEL, useMessageParents, type Audience } from '@/components/dashboard/DesktopBentoBlocks';
import { useStaffPresence } from '@/features/employees/hooks/useStaffAttendance';
import { useClassAttendanceOverviewLive } from '@/features/attendance/hooks/useAttendance';
import { useEvents } from '@/features/events/hooks/useEvents';
import { ManualStaffMark, time12 } from '@/features/principal/components/StaffPresenceCard';
import { ClassAttendancePopup, type ClassTileRow } from '@/features/principal/components/ClassAttendancePopup';
import { PRINCIPAL_TODO_KEY, usePrincipalTodoItems, type PrincipalTodoProps } from '@/features/principal/components/PrincipalDesktopBento';
import { CHIP, TaskForm, countdown, usePrincipalTasks } from '@/features/principal/components/PrincipalTodoCard';
import { updateTask, writeTick } from '@/features/reminders/tasks.storage';
import { CardTitle, ViewAll, WhatsAppIcon, openPhoneMenu, phoneDate, phoneGreeting } from './ui';

type State = StaffPresenceEntry['state'];
const STATE: Record<State, { color: string; text: string; icon: typeof Check }> = {
  arrived: { color: '#22a04b', text: 'present', icon: Check },
  absent: { color: '#ee2f2f', text: 'absent', icon: X },
  expected: { color: '#f08c00', text: 'not due yet', icon: Clock },
  on_leave: { color: '#7b8798', text: 'on leave', icon: Moon },
};
const TODO_ROWS = 3;

interface Props extends PrincipalTodoProps {
  firstName: string;
  coverState: 'ready' | 'loading' | 'failed';
}

/** The principal's phone home, as in the design picture. PrincipalWorkspace adds the rest below it. */
export function PrincipalPhoneHome({ firstName, coverState, ...todo }: Props) {
  const { onNavigate } = todo;
  return (
    <div className="ph px-3 pt-[10px] space-y-[9px]">
      <div className="flex items-center">
        <button type="button" onClick={() => openPhoneMenu()} aria-label="Menu" className="ph-round w-[30px] h-[30px] shrink-0 flex items-center justify-center"><Menu className="w-[15px] h-[15px]" strokeWidth={2.1} /></button>
        <span aria-hidden="true" className="ph-round ml-[12px] w-[31px] h-[31px] shrink-0 flex items-center justify-center"><Users className="w-[19px] h-[19px]" strokeWidth={1.9} /></span>
        <div className="ml-[7px] min-w-0">
          <h1 className="text-[18.5px] leading-[21px] font-bold truncate">{phoneGreeting()}{firstName ? `, ${firstName}` : ''}</h1>
          <p className="text-[11.5px] leading-[14px]">{phoneDate()}</p>
        </div>
      </div>
      <Staff uncovered={todo.uncovered} coverState={coverState} onNavigate={onNavigate} />
      <MonthCard onNavigate={onNavigate} />
      <ClassCard onNavigate={onNavigate} />
      <Todo {...todo} />
      <MessageParents />
    </div>
  );
}

function Staff({ uncovered, coverState, onNavigate }: Pick<Props, 'uncovered' | 'coverState' | 'onNavigate'>) {
  const { data: presence, isLoading, isError } = useStaffPresence();
  const { data: classDay } = useClassAttendanceOverviewLive();
  const [group, setGroup] = useState<'teachers' | 'all'>('teachers');
  const [selected, setSelected] = useState<string | null>(null);
  const people = useMemo(() => (presence?.staff ?? []).filter((p) => group === 'all' || p.group === 'teachers'), [presence, group]);
  const count = (s: State) => people.filter((p) => p.state === s).length;
  const person = people.find((p) => p.employeeId === selected);
  // Present and absent always show; the other two only when someone is in them.
  const chips = (['arrived', 'absent', 'expected', 'on_leave'] as const).filter((s, i) => i < 2 || count(s) > 0);
  const classes = Array.from(new Set(uncovered.map((u) => `${u.class}-${u.section}`)));

  return (
    <>
      <div className="ph-scroll -mx-3 px-3 py-[3px] !mt-[8px] flex items-center gap-[8px] text-[11.5px] font-semibold whitespace-nowrap">
        {chips.map((s) => {
          const Icon = STATE[s].icon;
          return (
            <span key={s} className="ph-round !bg-[#f7fafe] h-[27px] pl-[9px] pr-[15px] flex items-center gap-[7px]">
              <span className="w-[16px] h-[16px] rounded-full flex items-center justify-center text-white" style={{ background: STATE[s].color }}><Icon className="w-[10px] h-[10px]" strokeWidth={3.4} /></span>
              {presence ? count(s) : '–'} {STATE[s].text}
            </span>
          );
        })}
        <div role="group" aria-label="Whose attendance to show" className="ml-auto pl-[6px] flex gap-[9px]">
          {(['teachers', 'all'] as const).map((g) => (
            <button key={g} type="button" aria-pressed={group === g} onClick={() => { setGroup(g); setSelected(null); }}
              className={cn('ph-round h-[27px] px-[15px]', group === g ? '!bg-[#0f274f] text-white' : '!bg-[#f7fafe]')}>
              {g === 'teachers' ? 'Teachers' : 'All staff'}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? <div className="h-[66px] flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
        : people.length === 0 ? <p className="py-5 text-center text-[13px]">{isError ? "Couldn't load staff attendance." : 'No staff on the roll yet.'}</p> : (
          <div className="ph-scroll -mx-3 px-[15px] pt-[3px] flex gap-[13px]">
            {people.map((p) => {
              const Icon = STATE[p.state].icon;
              return (
                <button key={p.employeeId} type="button" onClick={() => setSelected(selected === p.employeeId ? null : p.employeeId)} aria-expanded={selected === p.employeeId}
                  aria-label={`${p.fullName}, ${STATE[p.state].text}`} className="shrink-0 w-[53px] flex flex-col items-center">
                  <span className="relative rounded-full border-2 bg-white" style={{ borderColor: STATE[p.state].color }}>
                    <StaffAvatar preset={p.avatarPreset} photoUrl={p.photoUrl} name={p.fullName} seed={p.employeeId} size={45} muted={p.state === 'on_leave'} />
                    <span className="absolute -bottom-[2px] -right-[2px] w-[16px] h-[16px] rounded-full flex items-center justify-center text-white border border-white" style={{ background: STATE[p.state].color }}>
                      <Icon className="w-[9px] h-[9px]" strokeWidth={3.6} />
                    </span>
                  </span>
                  <span className="mt-[3px] max-w-full truncate text-[11.5px] leading-[14px] font-medium">{p.fullName.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        )}

      {person && (
        <div className="ph-card p-3 text-[13px]">
          <b>{person.fullName}</b><span className="text-[#4a5a7d]">, {person.designation}</span>
          <p className="text-[12px] text-[#4a5a7d]">
            {person.state === 'arrived' ? `In school since ${time12(person.checkInTime) || '—'}${person.status === 'late' ? ' (late)' : ''}`
              : person.state === 'on_leave' ? 'On approved leave today'
              : person.state === 'expected' ? `Not due yet: ${person.shiftName} starts ${person.shiftStart}` : `Not in: ${person.shiftName} started ${person.shiftStart}`}
          </p>
          {person.state !== 'on_leave' && <ManualStaffMark key={person.employeeId} p={person} />}
        </div>
      )}

      <div className="ph-card !rounded-[9px] min-h-[30px] px-[11px] py-[5px] flex items-center gap-[10px] text-[12px] leading-[16px]">
        <Info className="w-[16px] h-[16px] shrink-0" strokeWidth={2} />
        {classes.length > 0 ? (
          <button type="button" onClick={() => onNavigate('/timetable/substitutes')} className="text-left">
            {classes.length === 1 ? 'One class needs' : `${classes.length} classes need`} a substitute today: <b>{classes.join(', ')}</b>
          </button>
        ) : (
          <span>{coverState === 'failed' ? "Couldn't check which classes need a substitute."
            : coverState === 'loading' ? 'Checking which classes need a substitute…'
            : classDay?.nonSchoolDay ? 'No school today, so no classes to cover.' : 'Every class has a teacher today.'}</span>
        )}
      </div>
    </>
  );
}

const DOTS = ['#7c4dff', '#f08c00', '#e03131', '#2f9e44'];

function MonthCard({ onNavigate }: { onNavigate: (path: string) => void }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const { data } = useEvents({ year, month: month + 1, limit: 100, sortBy: 'startDate', sortOrder: 'asc' });
  const events = new Map<number, { id: string; title: string; color: string }>();
  (data?.data ?? []).forEach((ev) => {
    const d = new Date(ev.startDate);
    if (d.getFullYear() !== year || d.getMonth() !== month || events.has(d.getDate())) return;
    events.set(d.getDate(), { id: ev._id, title: ev.title, color: DOTS[events.size % DOTS.length] });
  });
  const blanks = (new Date(year, month, 1).getDay() + 6) % 7; // Monday first
  const days = new Date(year, month + 1, 0).getDate();

  return (
    <section className="ph-card pt-[7px] pb-[6px]">
      <div className="pl-[13px] pr-[12px] flex items-center justify-between">
        <CardTitle>{now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</CardTitle>
        <ViewAll label="View Calendar" onClick={() => onNavigate('/calendar')} />
      </div>
      <div className="mt-[4px] px-[13px] grid grid-cols-7 text-center text-[10.5px] leading-[16px] text-[#33436a]">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="px-[13px] grid grid-cols-7">
        {Array.from({ length: blanks }, (_, i) => <span key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => i + 1).map((day) => {
          const ev = events.get(day);
          const today = day === now.getDate();
          return (
            <button key={day} type="button" aria-label={`${day}${ev ? `, ${ev.title}` : ''}`} aria-current={today ? 'date' : undefined}
              onClick={() => onNavigate(ev ? `/calendar/${ev.id}` : '/calendar')} className="relative h-[20px] flex items-center justify-center text-[11.5px]">
              <span className={cn(today ? 'w-[23px] h-[23px] -my-[1px] rounded-full bg-[#0f274f] text-white font-bold flex items-center justify-center'
                : ev ? 'font-bold' : (blanks + day) % 7 === 0 && 'text-[#e23b3b]')}>{day}</span>
              {ev && !today && <span className="absolute -bottom-[2px] w-[4.5px] h-[4.5px] rounded-full" style={{ background: ev.color }} />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function ClassCard({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { data, isLoading, isError } = useClassAttendanceOverviewLive();
  const [open, setOpen] = useState<ClassTileRow | null>(null);
  const rows = (data?.classes ?? []).map((r) => ({ ...r, marked: r.marked ?? r.present > 0 }));
  const label = (r: { class: string; section: string }) => (rows.filter((x) => x.class === r.class).length > 1 ? `${r.class}${r.section}` : r.class);

  return (
    <section className="ph-card pt-[6px] pb-[7px]">
      <div className="pl-[13px] pr-[12px] flex items-center justify-between">
        <CardTitle>Class attendance</CardTitle>
        <ViewAll onClick={() => onNavigate('/attendance')} />
      </div>
      {rows.length === 0 ? (
        <p className="py-2 text-center text-[12px]">{isLoading ? 'Loading…' : isError ? "Couldn't load class attendance." : 'No classes set up yet.'}</p>
      ) : (
        // Four to a screen; more classes slide in from the right.
        <div className="ph-scroll mt-[7px] px-[12px] flex gap-[10px]">
          {rows.map((r) => (
            <button key={`${r.class}-${r.section}`} type="button" onClick={() => setOpen(r)} aria-haspopup="dialog"
              aria-label={`Class ${label(r)}, ${r.marked ? `${r.present} of ${r.totalStudents} present` : 'not marked yet'}`}
              className={cn('h-[30px] shrink-0 basis-[calc((100%-30px)/4)] rounded-[10px] flex items-center justify-center gap-[5px] text-[13.5px] font-bold', r.marked ? 'bg-white' : 'ph-orange')}>
              <span className="truncate">{label(r)}</span>
              {r.marked ? <Check className="w-[14px] h-[14px] text-[#1F9254]" strokeWidth={2.8} /> : <Clock className="w-[14px] h-[14px]" strokeWidth={2.1} />}
            </button>
          ))}
        </div>
      )}
      {open && (
        <ClassAttendancePopup row={rows.find((r) => r.class === open.class && r.section === open.section) ?? open} label={label(open)} onClose={() => setOpen(null)}
          onOpenRegister={() => { setOpen(null); onNavigate(`/attendance/class/${encodeURIComponent(open.class)}/${encodeURIComponent(open.section)}`); }} />
      )}
    </section>
  );
}

function Todo(props: PrincipalTodoProps) {
  const items = usePrincipalTodoItems(props);
  const t = usePrincipalTasks(items, PRINCIPAL_TODO_KEY);
  const [all, setAll] = useState(false);
  const loading = props.approvalsLoading && items.length === 0;

  const rows: ReactNode[] = [
    ...t.mine.map((task) => {
      if (t.editing === task.id) {
        return (
          <li key={task.id} className="py-1.5">
            <TaskForm initial={{ title: task.title, time: task.time }} saveLabel="Save" onCancel={() => t.setEditing(null)}
              onSave={(title, time) => {
                // Editing a carried-over task with a new time moves it to today.
                updateTask(task.id, { title, time: time || undefined, ...(time && task.date < t.today ? { date: t.today } : {}) });
                t.setEditing(null);
              }} />
          </li>
        );
      }
      const chip = countdown(task, t.now, t.today);
      return (
        <TodoRow key={task.id} label={task.title} done={!!task.done} onTick={() => updateTask(task.id, { done: !task.done })} onOpen={() => t.setEditing(task.id)}
          note={chip ? <span className={cn('h-[17px] px-1.5 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1', CHIP[chip.tone])}><AlarmClock className="w-3 h-3" />{chip.text}</span>
            : task.date < t.today && !task.done ? <span className="text-[10.5px] text-[#C92A2A]">Carried over</span> : null}>
          <Tool label={`Edit "${task.title}"`} onClick={() => t.setEditing(task.id)}><Pencil className="w-[13px] h-[13px]" /></Tool>
          <Tool label={`Delete "${task.title}"`} onClick={() => t.remove(task)}><Trash2 className="w-[13px] h-[13px]" /></Tool>
        </TodoRow>
      );
    }),
    ...t.visibleAuto.map((it) => {
      const hidden = !!t.ticks[`hide:${it.id}`];
      return (
        <TodoRow key={it.id} label={it.label} done={!!t.ticks[it.id]} faded={hidden} note={it.note && <span className="text-[11px] text-[#4a5a7d]">{it.note}</span>}
          onTick={() => writeTick(PRINCIPAL_TODO_KEY, it.id, !t.ticks[it.id])} onOpen={it.onClick}>
          <Tool label={hidden ? `Show "${it.label}" again` : `Hide "${it.label}" for today`} onClick={() => writeTick(PRINCIPAL_TODO_KEY, `hide:${it.id}`, !hidden)}>
            {hidden ? <Plus className="w-[14px] h-[14px]" /> : <EyeOff className="w-[14px] h-[14px]" />}
          </Tool>
        </TodoRow>
      );
    }),
  ];
  const extra = [
    rows.length > TODO_ROWS && <button key="all" type="button" onClick={() => setAll(!all)} aria-expanded={all} className="h-[26px] font-semibold text-[#1b4f93]">{all ? 'Show fewer' : `Show all ${rows.length}`}</button>,
    t.hiddenCount > 0 && <button key="hidden" type="button" onClick={() => t.setShowHidden((v) => !v)} className="h-[26px]">{t.showHidden ? 'Hide hidden items' : `${t.hiddenCount} hidden, show`}</button>,
    t.later > 0 && <span key="later">{t.later} more on later days</span>,
  ].filter(Boolean);

  return (
    <section className="ph-card pl-[12px] pr-[10px] pt-[5px] pb-[5px]">
      <div className="flex items-center gap-[10px]">
        <CardTitle className="flex-1">To do today</CardTitle>
        <span className="text-[11.5px]">{loading ? '…' : `${t.left} left`}</span>
        <button type="button" onClick={() => { t.setAdding((v) => !v); t.setEditing(null); }} aria-expanded={t.adding} aria-label={t.adding ? 'Close new task' : 'Add a task'}
          className="relative w-[25px] h-[25px] rounded-full bg-[#0f274f] text-white flex items-center justify-center after:absolute after:-inset-2">
          {t.adding ? <X className="w-[14px] h-[14px]" /> : <Plus className="w-[14px] h-[14px]" strokeWidth={2.4} />}
        </button>
      </div>
      {t.adding && <div className="pt-2"><TaskForm saveLabel="Add" onSave={t.save} onCancel={() => t.setAdding(false)} /></div>}
      {rows.length === 0 ? <p className="py-3 text-center text-[12px]">{loading ? 'Loading…' : 'Nothing waiting for you today.'}</p>
        : <ul className="p-0 list-none divide-y divide-[#c3d8f3]">{all ? rows : rows.slice(0, TODO_ROWS)}</ul>}
      {extra.length > 0 && <div className="ph-line border-t flex items-center justify-center gap-5 text-[11.5px]">{extra}</div>}
    </section>
  );
}

const TodoRow = ({ label, done, faded, note, onTick, onOpen, children }: {
  label: string; done: boolean; faded?: boolean; note?: ReactNode; onTick: () => void; onOpen?: () => void; children: ReactNode;
}) => (
  <li className={cn('h-[27px] flex items-center', faded && 'opacity-50')}>
    <button type="button" onClick={onTick} aria-pressed={done} aria-label={`Mark "${label}" ${done ? 'not done' : 'done'}`} className="h-full pr-[12px] flex items-center">
      <span className={cn('w-[16px] h-[16px] rounded-full border flex items-center justify-center', done ? 'bg-[#22a04b] border-[#22a04b] text-white' : 'bg-white border-[#b9cdea]')}>
        {done && <Check className="w-[10px] h-[10px]" strokeWidth={3.4} />}
      </span>
    </button>
    <button type="button" onClick={onOpen} className={cn('h-full flex-1 min-w-0 truncate text-left text-[12.5px]', done && 'line-through text-[#6b7690]')}>{label}</button>
    {note}
    {children}
  </li>
);
const Tool = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} aria-label={label} className="h-full w-[28px] -mr-[2px] flex items-center justify-center text-[#7284a8]">{children}</button>
);

function MessageParents() {
  const m = useMessageParents();
  const [focused, setFocused] = useState(false);
  const writing = focused || !!m.text;
  return (
    <section className="ph-card px-[9px] pt-[7px] pb-[10px]">
      <CardTitle className="pl-[4px]">Message parents</CardTitle>
      <div role="group" aria-label="Send as" className="mt-[7px] h-[27px] rounded-[9px] bg-[#cbdffa] grid grid-cols-2">
        {([['whatsapp', 'WhatsApp', <WhatsAppIcon key="w" className="w-[15px] h-[15px]" />], ['voice', 'Voice message', <Mic key="v" className="w-[15px] h-[15px]" />]] as const).map(([value, text, icon]) => (
          <button key={value} type="button" aria-pressed={m.channel === value} onClick={() => m.setChannel(value)}
            className={cn('rounded-[9px] flex items-center justify-center gap-[10px] text-[12px]', m.channel === value ? 'bg-[#f9fbff] font-bold shadow-[0_1px_4px_rgba(80,140,215,.35)]' : 'font-medium')}>
            {icon}{text}
          </button>
        ))}
      </div>
      <textarea value={m.message} maxLength={1000} onChange={(e) => m.setMessage(e.target.value)} onFocus={() => setFocused(true)} aria-label="Message to parents"
        placeholder={m.channel === 'whatsapp' ? 'e.g. School will open at 9:30 am tomorrow because of fog.' : 'Type what the call should say…'}
        className={cn('block w-full mt-[8px] rounded-[9px] bg-[#f6f9fe] px-[10px] py-[6px] text-[11.5px] leading-[15px] placeholder:text-[#66738f] resize-none outline-none focus:ring-2 focus:ring-[#8fb8ee]', writing ? 'h-[90px] !text-[16px] !leading-[21px]' : 'h-[44px]')} />
      {/* Who gets it and Send appear once she starts writing. */}
      {writing && (
        <>
          <div className="mt-2 flex gap-2">
            <select value={m.audience} onChange={(e) => m.setAudience(e.target.value as Audience)} aria-label="Who gets it" className="flex-1 min-w-0 h-11 px-3 rounded-[11px] bg-white text-[13px] font-medium">
              {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </select>
            <button type="button" disabled={m.busy || !m.text} onClick={() => void m.send()}
              className={cn('h-11 px-4 rounded-[11px] text-white text-[13px] font-bold flex items-center gap-2 disabled:opacity-50', m.confirming ? 'bg-[#d9480f]' : 'ph-green')}>
              {m.busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {m.confirming ? 'Tap again to send' : m.channel === 'whatsapp' ? 'Send' : 'Start calls'}
            </button>
          </div>
          {m.confirming && <p className="mt-2 text-[12px]" role="status">This goes to <b>{AUDIENCE_LABEL[m.audience].toLowerCase()}</b> {m.channel === 'whatsapp' ? 'on WhatsApp' : 'as a phone call'}. Tap again to confirm.</p>}
        </>
      )}
    </section>
  );
}
