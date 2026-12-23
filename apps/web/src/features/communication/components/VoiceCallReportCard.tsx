import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, PhoneCall } from 'lucide-react';
import type { Communication } from '@schoolos/types';
import { communicationApi, type CallOutcome, type CallReportRow } from '../api/communication.api';
import { CallTranscriptViewer } from './CallTranscriptViewer';

const RANGES = [
  { id: 'today', label: 'Today', days: 0 },
  { id: '7d', label: 'Last 7 days', days: 6 },
  { id: '30d', label: 'Last 30 days', days: 29 },
] as const;

const OUTCOME_LABEL: Record<CallOutcome, string> = {
  answered: 'Answered',
  not_reached: 'Not reached',
  pending: 'Waiting for result',
  test: 'Test (no real call)',
};

const OUTCOME_STYLE: Record<CallOutcome, string> = {
  answered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  not_reached: 'bg-red-50 text-red-700 border-red-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  test: 'bg-[#EEF1F8] text-[#55607A] border-[#E8E2D6]',
};

/** IST calendar day, `days` before today. */
function istDay(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function duration(sec?: number): string {
  if (!sec) return '';
  return sec >= 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${sec}s`;
}

function downloadCsv(rows: CallReportRow[], from: string, to: string) {
  const head = ['Called at', 'Student', 'Class', 'Parent', 'Phone', 'Outcome', 'Duration (s)', 'Summary', 'Called by'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [
    new Date(r.calledAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    r.studentName, r.className, r.parentName, r.phone, OUTCOME_LABEL[r.outcome], r.durationSeconds ?? '', r.summary, r.calledBy,
  ].map(esc).join(','));
  const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `voice-calls-${from}-to-${to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Who was called, and whether each parent picked up — from the call records. */
export function VoiceCallReportCard() {
  const [range, setRange] = useState<(typeof RANGES)[number]['id']>('7d');
  const [outcome, setOutcome] = useState<CallOutcome | 'all'>('all');
  const days = RANGES.find((r) => r.id === range)!.days;
  const from = istDay(days);
  const to = istDay(0);

  const report = useQuery({
    queryKey: ['communications', 'call-report', from, to],
    queryFn: () => communicationApi.getCallReport({ from, to }),
    refetchInterval: 30_000,
  });

  const rows = useMemo(
    () => (report.data?.rows ?? []).filter((r) => outcome === 'all' || r.outcome === outcome),
    [report.data, outcome],
  );
  const t = report.data?.totals;

  const chips: Array<{ id: CallOutcome | 'all'; label: string; n: number }> = t
    ? [
        { id: 'all', label: 'All calls', n: t.placed },
        { id: 'answered', label: 'Answered', n: t.answered },
        { id: 'not_reached', label: 'Not reached', n: t.notReached },
        { id: 'pending', label: 'Waiting', n: t.pending },
        ...(t.test ? [{ id: 'test' as const, label: 'Test', n: t.test }] : []),
      ]
    : [];

  return (
    <div className="bg-white rounded-[18px] border border-[#E8E2D6] p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <PhoneCall className="w-4 h-4 text-[#254A9A]" />
          <h3 className="text-[15px] font-bold text-[#1B2A4E]">Voice Call Report</h3>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`h-7 px-2.5 rounded-full text-[11px] font-semibold border cursor-pointer ${
                range === r.id ? 'bg-[#1B2A4E] text-white border-[#1B2A4E]' : 'bg-[#FBF8F3] text-[#55607A] border-[#E8E2D6] hover:bg-[#EFEAE0]'
              }`}
            >
              {r.label}
            </button>
          ))}
          <button
            type="button"
            disabled={!rows.length}
            onClick={() => downloadCsv(rows, from, to)}
            className="h-7 px-2.5 rounded-full text-[11px] font-semibold border border-[#E8E2D6] bg-white text-[#254A9A] hover:bg-[#EEF1F8] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> CSV
          </button>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setOutcome(c.id)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                outcome === c.id ? 'bg-[#254A9A] text-white border-[#254A9A]' : 'bg-[#FBF8F3] text-[#1B2A4E] border-[#E8E2D6] hover:bg-[#EEF1F8]'
              }`}
            >
              {c.label} · {c.n}
            </button>
          ))}
        </div>
      )}

      {report.isLoading ? (
        <div className="py-6 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#254A9A]" /></div>
      ) : report.isError ? (
        <p className="text-xs text-red-600 py-3">Could not load the call report.</p>
      ) : rows.length === 0 ? (
        <p className="text-xs text-[#55607A] py-3">No voice calls in this period.</p>
      ) : (
        <div className="max-h-[420px] overflow-y-auto divide-y divide-[#E8E2D6]/60">
          {rows.map((r) => (
            <div key={r.communicationId} className="py-2.5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-bold text-[#1B2A4E]">{r.parentName}</span>
                  <span className="text-[#55607A]"> · {r.studentName}{r.className ? ` (${r.className})` : ''}</span>
                  {r.phone && <span className="text-[#7B859D]"> · {r.phone}</span>}
                  {r.summary && <p className="text-[11px] text-[#55607A] mt-0.5 line-clamp-2">{r.summary}</p>}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className={`px-2 py-0.5 rounded-full border font-semibold text-[11px] ${OUTCOME_STYLE[r.outcome]}`}>
                    {OUTCOME_LABEL[r.outcome]}{r.durationSeconds ? ` · ${duration(r.durationSeconds)}` : ''}
                  </span>
                  <span className="text-[10px] text-[#7B859D]">
                    {new Date(r.calledAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>
              {r.hasTranscript && (
                <CallTranscriptViewer
                  communication={{ _id: r.communicationId, type: 'call', status: r.status } as unknown as Communication}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
