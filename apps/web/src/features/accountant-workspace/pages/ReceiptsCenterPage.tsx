import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileText, Files, Loader2, ClipboardCheck, AlertTriangle, Receipt as ReceiptText } from 'lucide-react';
import { usePeriodSummary } from '../hooks/useReceiptsCenter';
import { receiptsCenterApi, saveBlob, type PackParts, type SummaryRow } from '../api/receipts-center.api';
import { feesApi } from '@/features/fees/api/fees.api';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { cn } from '@/lib/utils';

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

const ymd = (d: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const fmtDay = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

interface Preset { id: string; label: string; range: () => [string, string] }

const PRESETS: Preset[] = [
  { id: 'today', label: 'Today', range: () => { const t = ymd(new Date()); return [t, t]; } },
  { id: 'yesterday', label: 'Yesterday', range: () => { const d = new Date(); d.setDate(d.getDate() - 1); const t = ymd(d); return [t, t]; } },
  { id: 'week', label: 'This week', range: () => { const d = new Date(); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return [ymd(mon), ymd(d)]; } },
  { id: 'month', label: 'This month', range: () => { const d = new Date(); return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(d)]; } },
  { id: 'lastmonth', label: 'Last month', range: () => { const d = new Date(); return [ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), ymd(new Date(d.getFullYear(), d.getMonth(), 0))]; } },
  { id: 'year', label: 'Financial year', range: () => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return [ymd(new Date(y, 3, 1)), ymd(d)]; } },
];

type KindFilter = 'all' | SummaryRow['kind'];

const KIND_LABEL: Record<SummaryRow['kind'], string> = { fee: 'Fee', other: 'Other', voucher: 'Voucher' };
const KIND_STYLE: Record<SummaryRow['kind'], string> = {
  fee: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  other: 'bg-sky-50 text-sky-700 border-sky-100',
  voucher: 'bg-amber-50 text-amber-700 border-amber-100',
};

const card = 'bg-white border border-[#E8E2D6] rounded-[18px] shadow-xs';

export function ReceiptsCenterPage() {
  const [[from, to], setRange] = useState<[string, string]>(() => PRESETS[3].range());
  const [preset, setPreset] = useState<string | null>('month');
  const [filter, setFilter] = useState<KindFilter>('all');
  // "Cheques" in the accountant's rail opens this page showing cheques only.
  const [params, setParams] = useSearchParams();
  const chequesOnly = params.get('mode') === 'cheque';
  const [busy, setBusy] = useState<PackParts | 'row' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: settings } = useSchoolSettings();
  const { data: summary, isLoading, isError, error: loadError } = usePeriodSummary(from, to);

  const rangeInvalid = !from || !to || from > to;
  const total = summary ? summary.counts.receipts + summary.counts.voucher : 0;

  const visibleRows = useMemo(() => {
    const rows = (summary?.rows ?? []).filter((r) => !chequesOnly || r.mode === 'cheque');
    return (filter === 'all' ? rows : rows.filter((r) => r.kind === filter)).slice(0, 300);
  }, [summary, filter, chequesOnly]);

  async function download(parts: PackParts) {
    setBusy(parts);
    setError(null);
    try {
      const blob = await receiptsCenterApi.packBlob(from, to, parts);
      const label = parts === 'report' ? 'Report' : parts === 'receipts' ? 'Receipts' : 'Submission';
      saveBlob(blob, `Collection-${label}-${from}-to-${to}.pdf`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate the PDF');
    } finally {
      setBusy(null);
    }
  }

  async function downloadRow(row: SummaryRow) {
    setBusy('row');
    setError(null);
    try {
      const blob = row.kind === 'fee' ? await feesApi.downloadReceiptPdf(row.id) : await receiptsCenterApi.entryReceiptBlob(row.id);
      saveBlob(blob, `${row.number}.pdf`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download the receipt');
    } finally {
      setBusy(null);
    }
  }

  function applyPreset(p: Preset) {
    setRange(p.range());
    setPreset(p.id);
  }

  return (
    <div className="flex-1 w-full bg-[#FBF8F3] font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
      <div className="w-full max-w-[1100px] mx-auto px-4 py-6 md:py-8 space-y-5">
        <div className="flex items-center gap-3">
          {settings?.logoUrl && <img src={settings.logoUrl} alt="" className="w-11 h-11 rounded-full object-cover border border-[#E8E2D6]" />}
          <div>
            <h1 className="text-xl font-bold text-[#1B2A4E] leading-tight">Receipts &amp; Submission</h1>
            <p className="text-xs text-[#55607A] mt-0.5">
              Pick a date range, then download every receipt and a signed-off report as one PDF for review.
            </p>
          </div>
        </div>

        {/* Date range */}
        <div className={`${card} p-4 sm:p-5`}>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className={cn(
                  'h-8 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                  preset === p.id ? 'bg-[#1B2A4E] text-white' : 'bg-[#FBF8F3] border border-[#E8E2D6] text-[#55607A] hover:text-[#1B2A4E]',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className="text-xs font-semibold text-[#55607A]">From</span>
            <input
              type="date" value={from} max={to || undefined}
              onChange={(e) => { setRange([e.target.value, to]); setPreset(null); }}
              className="h-9 px-2.5 rounded-lg border border-[#E8E2D6] bg-[#FBF8F3] text-sm text-[#1B2A4E]"
            />
            <span className="text-xs font-semibold text-[#55607A]">to</span>
            <input
              type="date" value={to} min={from || undefined}
              onChange={(e) => { setRange([from, e.target.value]); setPreset(null); }}
              className="h-9 px-2.5 rounded-lg border border-[#E8E2D6] bg-[#FBF8F3] text-sm text-[#1B2A4E]"
            />
            {rangeInvalid && <span className="text-xs text-red-600">Choose a valid range</span>}
          </div>
        </div>

        {/* Totals */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-[18px] bg-[#1B2A4E] p-4">
            <p className="text-[11px] font-semibold text-indigo-200 tracking-wide">TOTAL INCOME</p>
            <p className="text-2xl font-bold text-white mt-1">{fmt(summary?.totals.totalIncome ?? 0)}</p>
            <p className="text-xs text-indigo-200 mt-0.5">{summary?.counts.receipts ?? 0} receipts</p>
          </div>
          <div className={`${card} p-4`}>
            <p className="text-[11px] font-semibold text-gray-400 tracking-wide">FEE COLLECTION</p>
            <p className="text-xl font-bold text-[#1B2A4E] mt-1">{fmt(summary?.totals.feeCollected ?? 0)}</p>
            <p className="text-xs text-[#55607A] mt-0.5">{summary?.counts.fee ?? 0} fee receipts</p>
          </div>
          <div className={`${card} p-4`}>
            <p className="text-[11px] font-semibold text-gray-400 tracking-wide">OTHER RECEIPTS</p>
            <p className="text-xl font-bold text-[#1B2A4E] mt-1">{fmt(summary?.totals.otherReceived ?? 0)}</p>
            <p className="text-xs text-[#55607A] mt-0.5">{summary?.counts.other ?? 0} non-fee receipts</p>
          </div>
          <div className={`${card} p-4`}>
            <p className="text-[11px] font-semibold text-gray-400 tracking-wide">PAYOUTS (VOUCHERS)</p>
            <p className="text-xl font-bold text-[#1B2A4E] mt-1">{fmt(summary?.totals.vouchersPaid ?? 0)}</p>
            <p className="text-xs text-[#55607A] mt-0.5">{summary?.counts.voucher ?? 0} vouchers</p>
          </div>
        </div>

        {/* Download */}
        <div className={`${card} p-4 sm:p-5`}>
          <div className="flex flex-col lg:flex-row lg:items-center gap-4">
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-[#1B2A4E] flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-emerald-600" /> Submission pack
              </h2>
              <p className="text-xs text-[#55607A] mt-1 leading-relaxed">
                One PDF with the summary report (totals by mode, day, class and fee head, a full ledger and sign-off lines)
                followed by every receipt and voucher in the range, two to a page — branded with your school&apos;s name and logo.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 shrink-0">
              <button
                type="button"
                disabled={rangeInvalid || total === 0 || busy !== null}
                onClick={() => void download('both')}
                className="h-11 px-5 rounded-xl bg-[#1B2A4E] hover:bg-[#254A9A] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy === 'both' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Download report + receipts
              </button>
              <button
                type="button"
                disabled={rangeInvalid || total === 0 || busy !== null}
                onClick={() => void download('report')}
                className="h-11 px-4 rounded-xl border border-[#E8E2D6] bg-white hover:bg-[#FBF8F3] disabled:opacity-50 text-[#1B2A4E] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy === 'report' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                Report only
              </button>
              <button
                type="button"
                disabled={rangeInvalid || total === 0 || busy !== null}
                onClick={() => void download('receipts')}
                className="h-11 px-4 rounded-xl border border-[#E8E2D6] bg-white hover:bg-[#FBF8F3] disabled:opacity-50 text-[#1B2A4E] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy === 'receipts' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Files className="w-4 h-4" />}
                Receipts only
              </button>
            </div>
          </div>
          {busy && busy !== 'row' && (
            <p className="text-xs text-[#55607A] mt-3">Building your PDF — a large range can take a few seconds…</p>
          )}
          {(error || isError) && (
            <p className="text-xs text-red-600 mt-3 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              {error ?? (loadError instanceof Error ? loadError.message : 'Could not load receipts')}
            </p>
          )}
        </div>

        {/* Mode split + list */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={`${card} p-4 sm:p-5 lg:col-span-4 self-start`}>
            <h3 className="text-sm font-bold text-[#1B2A4E] mb-3">Income by payment mode</h3>
            {summary && summary.byMode.length > 0 ? (
              <div className="space-y-2.5">
                {summary.byMode.map((b) => (
                  <div key={b.key}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#1B2A4E]">{b.label} <span className="text-gray-400">· {b.count}</span></span>
                      <span className="font-semibold text-[#1B2A4E]">{fmt(b.amount)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#EEF1F8] mt-1 overflow-hidden">
                      <div className="h-full bg-[#1B2A4E] rounded-full" style={{ width: `${Math.max(3, (b.amount / (summary.totals.totalIncome || 1)) * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#55607A] py-4">{isLoading ? 'Loading…' : 'No income in this range.'}</p>
            )}
            <div className="mt-4 pt-3 border-t border-[#E8E2D6] flex items-center justify-between text-sm">
              <span className="font-semibold text-[#55607A]">Net (income − payouts)</span>
              <span className={cn('font-bold', (summary?.totals.net ?? 0) < 0 ? 'text-red-600' : 'text-emerald-700')}>{fmt(summary?.totals.net ?? 0)}</span>
            </div>
          </div>

          <div className={`${card} lg:col-span-8 overflow-hidden`}>
            <div className="flex flex-wrap items-center gap-2 p-3.5 border-b border-[#E8E2D6]">
              <ReceiptText className="w-4 h-4 text-[#254A9A]" />
              <h3 className="text-sm font-bold text-[#1B2A4E] mr-auto">{chequesOnly ? 'Cheques in this range' : 'Receipts in this range'}</h3>
              {chequesOnly && (
                <button type="button" onClick={() => setParams({})} className="h-7 px-3 rounded-full text-[11px] font-semibold text-[#254A9A] hover:underline cursor-pointer">
                  Show all modes
                </button>
              )}
              {(['all', 'fee', 'other', 'voucher'] as KindFilter[]).map((k) => (
                <button
                  key={k} type="button" onClick={() => setFilter(k)}
                  className={cn(
                    'h-7 px-3 rounded-full text-[11px] font-semibold cursor-pointer',
                    filter === k ? 'bg-[#1B2A4E] text-white' : 'bg-[#FBF8F3] border border-[#E8E2D6] text-[#55607A]',
                  )}
                >
                  {k === 'all' ? 'All' : KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <div className="max-h-[480px] overflow-y-auto divide-y divide-[#E8E2D6]/60">
              {visibleRows.map((r) => (
                <div key={`${r.kind}-${r.id}`} className="flex items-center gap-3 px-3.5 py-2.5">
                  <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0', KIND_STYLE[r.kind])}>{KIND_LABEL[r.kind]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1B2A4E] truncate">{r.party}</p>
                    <p className="text-[11px] text-[#55607A] truncate">{r.number} · {fmtDay(r.date)} · {r.detail} · {r.modeLabel}</p>
                  </div>
                  <p className={cn('text-sm font-bold shrink-0', r.kind === 'voucher' ? 'text-amber-700' : 'text-[#1B2A4E]')}>
                    {r.kind === 'voucher' ? '−' : ''}{fmt(r.amount)}
                  </p>
                  <button
                    type="button" title="Download this receipt" disabled={busy !== null} onClick={() => void downloadRow(r)}
                    className="w-8 h-8 rounded-lg border border-[#E8E2D6] hover:bg-[#FBF8F3] disabled:opacity-50 flex items-center justify-center text-[#55607A] cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {!visibleRows.length && (
                <p className="p-10 text-center text-sm text-[#55607A]">{isLoading ? 'Loading…' : chequesOnly ? 'No cheques in this date range.' : 'No receipts in this date range.'}</p>
              )}
            </div>
            {(summary?.rows.length ?? 0) > 300 && filter === 'all' && (
              <p className="px-4 py-2 text-[11px] text-[#55607A] border-t border-[#E8E2D6]">
                Showing the first 300 — the downloaded pack includes all {summary?.rows.length}.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ReceiptsCenterPage;
