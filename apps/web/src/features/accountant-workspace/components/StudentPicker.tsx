import { useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { Student } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useStudentsPaginated } from '@/features/students/hooks/useStudents';

const CLASS_QUERY = /^(?:class\s*)?(\d{1,2}|x{0,1}(?:ix|iv|v?i{0,3})|lkg|ukg|kg|nursery|prep|playgroup)[\s-]*([a-e])?$/i;

/** "4B", "class 4-b" and "LKG" are class searches; everything else is a name. */
export function parseClassQuery(q: string): { class: string; section?: string } | null {
  const m = q.trim().match(CLASS_QUERY);
  return m?.[1] ? { class: m[1].toUpperCase(), section: m[2]?.toUpperCase() } : null;
}

/** Search box with a drop list of students. Arrow keys and Enter work too. */
export function StudentPicker({ onPick, className, autoFocus }: { onPick: (s: Student) => void; className?: string; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setTimeout(() => { setQuery(text.trim()); setCursor(0); }, 250);
    return () => clearTimeout(id);
  }, [text]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const active = open && query.length > 0;
  const byClass = parseClassQuery(query);
  const { data, isFetching, isError } = useStudentsPaginated(
    active ? { status: 'active', limit: byClass ? 60 : 12, ...(byClass ?? { search: query }) } : { status: 'active', limit: 1 },
  );
  const waiting = isFetching || text.trim() !== query;
  const rows = active && !waiting ? data?.data ?? [] : [];

  const pick = (s: Student) => { onPick(s); setText(''); setQuery(''); setOpen(false); };

  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <div className="h-[46px] px-[18px] flex items-center gap-3 rounded-full bg-white border-2 border-[#C49B2B] focus-within:border-[#1B2A4E]">
        <Search className="w-[18px] h-[18px] shrink-0 text-[#6B5414]" />
        <input
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => Math.min(c + 1, rows.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
            if (e.key === 'Enter' && rows[cursor]) { e.preventDefault(); pick(rows[cursor]); }
          }}
          role="combobox"
          aria-expanded={active}
          aria-controls="student-picker-list"
          aria-label="Search student or class"
          placeholder="Search student or class"
          className="flex-1 min-w-0 bg-transparent text-[15px] text-[#1B2A4E] placeholder:text-[#6B6F7E] outline-none"
        />
        {active && waiting && <Loader2 className="w-4 h-4 animate-spin text-[#6B5414]" />}
      </div>
      {active && !waiting && (
        <div id="student-picker-list" role="listbox"
          className="absolute z-20 inset-x-0 top-[52px] max-h-[270px] overflow-y-auto rounded-[20px] bg-white p-1.5 shadow-[0_18px_50px_-12px_rgba(27,42,78,0.4)]">
          {rows.map((s, i) => (
            <button key={s._id} type="button" role="option" aria-selected={i === cursor} onClick={() => pick(s)} onMouseEnter={() => setCursor(i)}
              className={cn('w-full px-3 py-2 rounded-[14px] flex items-center justify-between gap-3 text-left cursor-pointer', i === cursor && 'bg-[#FFF4D2]')}>
              <span className="min-w-0 truncate text-[14.5px] font-semibold text-[#1B2A4E]">{s.fullName}</span>
              <span className="shrink-0 text-[13px] text-[#55607A]">{s.class} {s.section}</span>
            </button>
          ))}
          {rows.length === 0 && (
            <p className="px-3 py-3 text-[14px] text-[#55607A]">{isError ? 'Could not search just now. Try again.' : 'No student found.'}</p>
          )}
        </div>
      )}
    </div>
  );
}
