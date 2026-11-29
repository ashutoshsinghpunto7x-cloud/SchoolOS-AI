import { useState } from 'react';
import { BarChart3, CalendarClock, ChevronDown, GraduationCap, IndianRupee, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  amountOf,
  parseReply,
  percentOf,
  segment,
  type ReplyBlock,
  type ReplyKind,
  type ReplyRow,
} from './parseReply';

const COLLAPSE_AFTER = 6;

const KIND_META: Record<ReplyKind, { label: string; icon: typeof BarChart3; tint: string }> = {
  attendance: { label: 'Attendance', icon: BarChart3, tint: 'bg-[#FFF1E3] text-[#D9822B]' },
  fees: { label: 'Fees', icon: IndianRupee, tint: 'bg-[#E8F5EE] text-[#1E8E5A]' },
  timetable: { label: 'Timetable', icon: CalendarClock, tint: 'bg-[#E9EEFB] text-[#254A9A]' },
  student: { label: 'Student', icon: GraduationCap, tint: 'bg-[#F1EAFB] text-[#6B3FB5]' },
  general: { label: 'Assistant', icon: Sparkles, tint: 'bg-[#F5F1E8] text-[#1B2A4E]' },
};

/** Attendance percentage colours: healthy / watch / needs attention. */
function percentTone(p: number): string {
  if (p >= 90) return 'bg-[#E3F5EA] text-[#1E7A4C]';
  if (p >= 75) return 'bg-[#FFF3D6] text-[#9A6A00]';
  return 'bg-[#FDE7E4] text-[#C0392B]';
}

/** Text with percentages and rupee amounts picked out. Attendance percentages get status colours. */
const RichText = ({ text, kind, className }: { text: string; kind: ReplyKind; className?: string }) => (
  <span className={className}>
    {segment(text).map((s, i) => {
      if (s.tone === 'money') return <strong key={i} className="font-semibold text-[#1B2A4E] tabular-nums">{s.text}</strong>;
      if (s.tone === 'percent') {
        const p = percentOf(s.text);
        if (kind === 'attendance' && p !== null) {
          return (
            <span key={i} className={cn('px-1.5 py-0.5 rounded-md text-[12px] font-semibold tabular-nums', percentTone(p))}>
              {s.text}
            </span>
          );
        }
        return <strong key={i} className="font-semibold text-[#1B2A4E] tabular-nums">{s.text}</strong>;
      }
      return <span key={i}>{s.text}</span>;
    })}
  </span>
);

const ShowMore = ({ expanded, hidden, onToggle }: { expanded: boolean; hidden: number; onToggle: () => void }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-expanded={expanded}
    className="w-full flex items-center justify-center gap-1 py-2 text-[12px] font-medium text-[#55607A] hover:text-[#1B2A4E] hover:bg-[#FBF8F3] transition-colors cursor-pointer border-t border-[#EFEAE0]"
  >
    {expanded ? 'Show less' : `Show ${hidden} more`}
    <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', expanded && 'rotate-180')} />
  </button>
);

const RowsTable = ({ rows, kind }: { rows: ReplyRow[]; kind: ReplyKind }) => {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, COLLAPSE_AFTER);
  const showIndex = rows.some((r) => r.meta) && kind !== 'timetable';
  return (
    <div className="rounded-xl border border-[#E8E2D6] bg-white overflow-hidden">
      <ul className="m-0 p-0 list-none divide-y divide-[#F1ECE1]">
        {visible.map((r, i) => (
          <li key={`${r.name}-${i}`} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
            {showIndex && (
              <span className="w-5 text-[11px] text-[#8A93A8] tabular-nums shrink-0 text-center">{i + 1}</span>
            )}
            <div className="min-w-0 flex-1">
              <div
                className={cn(
                  'font-medium text-[#1B2A4E] break-words',
                  kind === 'timetable' && 'text-[#254A9A]',
                )}
              >
                {r.name}
              </div>
              {r.meta && <div className="text-[11px] text-[#8A93A8] leading-tight">{r.meta}</div>}
            </div>
            {r.value && <RichText
              text={r.value}
              kind={kind}
              className="text-right text-[#33405E] max-w-[55%] break-words leading-snug"
            />}
          </li>
        ))}
      </ul>
      {rows.length > COLLAPSE_AFTER && (
        <ShowMore expanded={expanded} hidden={rows.length - COLLAPSE_AFTER} onToggle={() => setExpanded((v) => !v)} />
      )}
    </div>
  );
};

const BulletList = ({ items, kind }: { items: string[]; kind: ReplyKind }) => {
  const [expanded, setExpanded] = useState(false);
  const collapsible = items.length > COLLAPSE_AFTER + 2;
  const visible = collapsible && !expanded ? items.slice(0, COLLAPSE_AFTER) : items;
  return (
    <div className="rounded-xl border border-[#E8E2D6] bg-white overflow-hidden">
      <ul className="m-0 px-3 py-2 list-none space-y-1.5">
        {visible.map((it, i) => (
          <li key={i} className="flex gap-2 text-[13px] leading-snug text-[#33405E]">
            <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-[#D9822B] shrink-0" />
            <RichText text={it} kind={kind} />
          </li>
        ))}
      </ul>
      {collapsible && (
        <ShowMore expanded={expanded} hidden={items.length - COLLAPSE_AFTER} onToggle={() => setExpanded((v) => !v)} />
      )}
    </div>
  );
};

/** Plain figures read straight from the answer — nothing derived beyond counting and min/max of what is shown. */
function buildStats(blocks: ReplyBlock[], kind: ReplyKind): { label: string; value: string; tone?: string }[] {
  const rows = blocks.flatMap((b) => (b.type === 'rows' ? b.rows : []));
  const items = blocks.flatMap((b) => (b.type === 'list' ? b.items : []));
  const count = rows.length || items.length;
  if (count < 3) return [];
  const stats: { label: string; value: string; tone?: string }[] = [{ label: 'Listed', value: String(count) }];
  if (kind === 'attendance') {
    const pcts = rows.map((r) => percentOf(r.value)).filter((p): p is number => p !== null);
    if (pcts.length >= rows.length * 0.8 && pcts.length >= 2) {
      const min = Math.min(...pcts);
      const max = Math.max(...pcts);
      stats.push({ label: 'Lowest', value: `${min}%`, tone: percentTone(min) });
      stats.push({ label: 'Highest', value: `${max}%`, tone: percentTone(max) });
    }
  }
  if (kind === 'fees') {
    const amounts = rows.map((r) => amountOf(r.value)).filter((a): a is number => a !== null);
    if (amounts.length >= rows.length * 0.8 && amounts.length >= 2) {
      stats.push({ label: 'Largest', value: `₹${Math.max(...amounts).toLocaleString('en-IN')}` });
    }
  }
  return stats;
}

interface ReplyRendererProps {
  text: string;
  /** The user's question — used only to pick the layout (attendance / fees / …). */
  query?: string;
}

/**
 * Renders an assistant text answer. Structured answers (lists, label/value lines) become a card with
 * tables and badges; everything else is a normal chat paragraph. The wording is never altered.
 */
export const ReplyRenderer = ({ text, query }: ReplyRendererProps) => {
  const { kind, blocks, structured } = parseReply(text, query);

  if (!structured) {
    const paragraphs = blocks.filter((b): b is Extract<ReplyBlock, { type: 'paragraph' }> => b.type === 'paragraph');
    // Small structures (a short list or one or two lines) stay in the bubble as tidy text.
    const rest = blocks.some((b) => b.type !== 'paragraph');
    if (!rest) {
      return (
        <div className="space-y-1.5">
          {paragraphs.map((p, i) => (
            <p key={i} className="m-0">
              <RichText text={p.text} kind="general" />
            </p>
          ))}
        </div>
      );
    }
  }

  const meta = KIND_META[kind];
  const Icon = meta.icon;
  const firstParagraph = blocks[0]?.type === 'paragraph' ? blocks[0] : null;
  const body = firstParagraph ? blocks.slice(1) : blocks;
  const stats = buildStats(blocks, kind);

  return (
    <div className="space-y-2.5 w-full">
      <div className="flex items-start gap-2.5">
        <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0', meta.tint)}>
          <Icon className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8A93A8]">{meta.label}</div>
          {firstParagraph && (
            <p className="m-0 text-[14px] font-semibold text-[#1B2A4E] leading-snug">
              <RichText text={firstParagraph.text} kind={kind} />
            </p>
          )}
        </div>
      </div>

      {stats.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl border border-[#E8E2D6] bg-[#FBF8F3] px-2.5 py-2">
              <div className="text-[10.5px] text-[#8A93A8] font-medium">{s.label}</div>
              <div className={cn('mt-0.5 text-[17px] font-bold text-[#1B2A4E] tabular-nums leading-none', s.tone && `inline-block px-1.5 py-1 rounded-md text-[14px] ${s.tone}`)}>
                {s.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {body.map((b, i) => {
        switch (b.type) {
          case 'heading':
            return (
              <h4 key={i} className="m-0 pt-1 text-[11px] font-semibold uppercase tracking-wide text-[#55607A]">
                {b.text}
              </h4>
            );
          case 'paragraph':
            return (
              <p key={i} className="m-0 text-[13px] leading-relaxed text-[#33405E]">
                <RichText text={b.text} kind={kind} />
              </p>
            );
          case 'list':
            return <BulletList key={i} items={b.items} kind={kind} />;
          case 'rows':
            return <RowsTable key={i} rows={b.rows} kind={kind} />;
        }
      })}
    </div>
  );
};
