import { useEffect, useRef, useState } from 'react';
import { localDateString } from '@/lib/date';
import { createPortal } from 'react-dom';
import { BellRing, CheckCircle2, Clock, ExternalLink, Loader2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import type { ClassAttendanceOverviewRow, RemindUnmarkedResult } from '@schoolos/types';
import { useAppointMarker, useClassMarkers, useRemindUnmarked, useRevokeMarker } from '@/features/attendance/hooks/useAttendance';
import { useTeacherList } from '@/features/teachers/hooks/useTeachers';

const REASON_LABEL = { first_period_substitute: 'covering first period', appointed: 'appointed', class_teacher: 'class teacher' } as const;

/**
 * Who else will mark this class today, and a picker to appoint someone (e.g.
 * the class teacher is on leave). The appointee gets a notification and the
 * class appears on their dashboard; the principal can remove them again.
 */
const dayShort = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function MarkersSection({ cls, section, full }: { cls: string; section: string; full: string }) {
  const { data } = useClassMarkers(cls, section);
  const { data: teachers = [] } = useTeacherList();
  const appoint = useAppointMarker();
  const revoke = useRevokeMarker();
  const [picking, setPicking] = useState(false);
  const [teacherId, setTeacherId] = useState('');
  const today = localDateString();
  // Away for a few days: appoint once till the class teacher is back (the server allows up to two months).
  const [dateTo, setDateTo] = useState(today);
  const maxDate = localDateString(new Date(Date.now() + 62 * 86_400_000));
  const row = data?.classes[0];
  const others = row?.others ?? [];
  const taken = new Set([row?.classTeacher?.teacherId, ...others.map((o) => o.teacherId)]);

  const save = () => appoint.mutate({ class: cls, section, teacherId, dateFrom: today, dateTo: dateTo > today ? dateTo : today }, {
    onSuccess: () => {
      const span = dateTo > today ? `till ${dayShort(dateTo)}` : 'today';
      toast.success(`${teachers.find((t) => t._id === teacherId)?.fullName ?? 'Teacher'} can mark ${full} ${span} and has been notified`);
      setPicking(false); setTeacherId(''); setDateTo(today);
    },
    onError: (err) => toast.error((err as Error).message),
  });

  return (
    <div className="mt-4 rounded-2xl border border-[#E8E2D6] p-3">
      <div className="text-[14px] font-semibold text-[#1B2A4E]">Also marking today</div>
      {others.length === 0 ? (
        <p className="text-[13px] text-[#55607A] mt-1">Nobody else. Appoint a teacher if the class teacher is away.</p>
      ) : (
        <ul className="mt-1.5 space-y-1">
          {others.map((o) => (
            <li key={o.teacherId} className="flex items-center gap-2 text-[13px] text-[#1B2A4E]">
              <span className="flex-1"><b>{o.name || 'Teacher'}</b> · {REASON_LABEL[o.reason]}{o.dateTo ? ` · till ${dayShort(o.dateTo)}` : ''}</span>
              {o.reason === 'appointed' && o.appointmentId && (
                <button type="button" disabled={revoke.isPending}
                  onClick={() => revoke.mutate(o.appointmentId!, { onSuccess: () => toast.success(`${o.name} removed`), onError: (e) => toast.error((e as Error).message) })}
                  className="text-[12px] font-semibold text-red-600 hover:underline disabled:opacity-50">Remove</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {picking ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <select aria-label={`Teacher to mark ${full}`} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}
            className="h-10 flex-1 min-w-[180px] rounded-xl border border-[#DEE2E6] px-2 text-[14px] text-[#1B2A4E]">
            <option value="">Choose a teacher…</option>
            {teachers.filter((t) => !taken.has(t._id)).map((t) => <option key={t._id} value={t._id}>{t.fullName}</option>)}
          </select>
          <label className="h-10 inline-flex items-center gap-1.5 rounded-xl border border-[#DEE2E6] px-2 text-[13px] text-[#55607A]">
            Till
            <input type="date" aria-label={`Last day this teacher marks ${full}`} value={dateTo} min={today} max={maxDate}
              onChange={(e) => setDateTo(e.target.value || today)}
              className="bg-transparent text-[14px] text-[#1B2A4E] focus:outline-none" />
          </label>
          <button type="button" disabled={!teacherId || appoint.isPending} onClick={save}
            className="h-10 px-4 rounded-xl bg-[#1B2A4E] text-white text-[14px] font-semibold disabled:opacity-50">
            {appoint.isPending ? 'Saving…' : 'Appoint'}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setPicking(true)}
          className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#254A9A] hover:underline">
          <UserPlus className="w-4 h-4" /> Appoint someone to mark {full}
        </button>
      )}
    </div>
  );
}

export type ClassTileRow = ClassAttendanceOverviewRow;

const firstName = (name: string) => name.replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, '').split(' ')[0];

/** What the principal sees after tapping a class tile: its status, and a one-tap reminder to the class teacher. */
export function ClassAttendancePopup({
  row, label, onClose, onOpenRegister,
}: {
  row: ClassTileRow;
  label: string;
  onClose: () => void;
  onOpenRegister: () => void;
}) {
  const remind = useRemindUnmarked();
  const { data: markers } = useClassMarkers(row.class, row.section);
  const alsoMarking = markers?.classes[0]?.others.length ?? 0;
  const full = `${row.class}-${row.section}`;
  const defaultMessage = `Attendance for ${full} hasn't been marked yet today. Please mark it now.`;
  const [message, setMessage] = useState(defaultMessage);
  const [result, setResult] = useState<{ tone: 'ok' | 'info' | 'warn'; text: string } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const teacher = row.classTeacherName;
  const pct = row.totalStudents > 0 ? Math.round((row.present / row.totalStudents) * 100) : null;

  const send = async () => {
    try {
      const res: RemindUnmarkedResult = await remind.mutateAsync({
        class: row.class, section: row.section, message: message.trim() === defaultMessage ? undefined : message.trim(),
      });
      if (res.reminded.length) {
        const names = res.reminded.map((r) => r.teacherName).join(' and ');
        setResult({ tone: 'ok', text: `Sent to ${names}. It pops up on their screen until they open it.` });
        toast.success(`Reminder sent to ${res.reminded.map((r) => firstName(r.teacherName)).join(' and ')}`);
      } else if (res.recentlyReminded.length) {
        setResult({ tone: 'info', text: `${res.recentlyReminded[0]} was already reminded in the last 10 minutes, so no second message went. Try again a little later.` });
      } else if (res.noTeacher.length) {
        setResult({ tone: 'warn', text: `${teacher ?? 'The class teacher'} has no active login, so the reminder couldn't be delivered. Please call them or open the register yourself.` });
      } else if (!res.unmarked.includes(full)) {
        setResult({ tone: 'ok', text: `${full} has just been marked. No reminder needed.` });
      } else {
        setResult({ tone: 'warn', text: 'Nothing was sent. Please try again.' });
      }
    } catch (err) {
      setResult({ tone: 'warn', text: err instanceof Error ? err.message : 'Could not send the reminder' });
    }
  };

  const resultTone = { ok: 'bg-[#EBFBEE] text-[#2B8A3E]', info: 'bg-[#E7F5FF] text-[#1864AB]', warn: 'bg-[#FFF4E6] text-[#A84300]' };

  // Portalled to <body>: the dashboard cards can be their own stacking layers
  // (winter scene), which would otherwise let a neighbouring card cover the popup.
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/35 backdrop-blur-[2px] px-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="class-popup-title" className="w-full max-w-[440px] bg-white rounded-[24px] shadow-[0_24px_64px_rgba(27,42,78,0.25)] p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="class-popup-title" className="m-0 text-[22px] font-bold text-[#1B2A4E]">Class {label}</h3>
            <p className="m-0 mt-1 text-[15px] text-[#55607A]">
              {teacher ? <>Class teacher: <b className="text-[#1B2A4E]">{teacher}</b></> : 'No class teacher assigned'}
            </p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full hover:bg-[#F1F3F5] flex items-center justify-center text-[#55607A] cursor-pointer shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        {row.marked ? (
          <div className="mt-5 rounded-2xl bg-[#EBFBEE] p-4 flex items-center gap-3">
            <CheckCircle2 className="w-7 h-7 text-[#2B8A3E] shrink-0" />
            <div className="text-[15px] text-[#1B2A4E]">
              <b>Attendance is marked.</b>
              <div className="text-[14px] text-[#3B4660]">
                {row.present} present · {row.absent} absent{pct !== null ? ` · ${pct}%` : ''} of {row.totalStudents}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 rounded-2xl bg-[#FFF4E6] p-4 flex items-center gap-3">
              <Clock className="w-7 h-7 text-[#E8590C] shrink-0" />
              <div className="text-[15px] text-[#1B2A4E]">
                <b>Not marked yet today.</b>
                <div className="text-[14px] text-[#3B4660]">{row.totalStudents} students on the roll</div>
              </div>
            </div>

            {teacher ? (
              <>
                <label className="block mt-4 text-[14px] font-semibold text-[#1B2A4E]" htmlFor="class-remind-msg">Message to {firstName(teacher)}</label>
                <textarea
                  id="class-remind-msg"
                  rows={3}
                  maxLength={500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DEE2E6] px-3 py-2.5 text-[15px] text-[#1B2A4E] focus:outline-none focus:border-[#1B2A4E]/40 resize-none"
                />
              </>
            ) : (
              <p className="mt-4 text-[14px] text-[#55607A]">There's no class teacher to remind. Assign one under Classes, appoint a teacher below, or open the register and mark it yourself.</p>
            )}
            <MarkersSection cls={row.class} section={row.section} full={full} />
          </>
        )}

        {result && <p role="status" className={`mt-3 rounded-xl px-3 py-2.5 text-[14px] ${resultTone[result.tone]}`}>{result.text}</p>}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button type="button" onClick={onOpenRegister} className="h-11 px-4 rounded-full text-[15px] font-semibold text-[#1B2A4E] bg-[#F1F3F5] hover:bg-[#E9ECEF] inline-flex items-center gap-2 cursor-pointer">
            <ExternalLink className="w-4 h-4" /> Open register
          </button>
          {!row.marked && teacher && result?.tone !== 'ok' && (
            <button
              type="button"
              disabled={remind.isPending || !message.trim()}
              onClick={() => void send()}
              className="h-11 px-5 rounded-full bg-[#1E6B3A] hover:bg-[#185A30] text-white text-[15px] font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {remind.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
              Remind {firstName(teacher)}{alsoMarking ? ` + ${alsoMarking}` : ''}
            </button>
          )}
          {result?.tone === 'ok' && (
            <button type="button" onClick={onClose} className="h-11 px-5 rounded-full bg-[#1B2A4E] text-white text-[15px] font-bold cursor-pointer">Done</button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
