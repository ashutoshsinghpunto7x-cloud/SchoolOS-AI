import { useState } from 'react';
import { Download, Printer, Loader2 } from 'lucide-react';
import { useDeskEntries } from '../hooks/useReceiptsCenter';
import { receiptsCenterApi, saveBlob, type DeskEntry, type DeskEntryKind } from '../api/receipts-center.api';

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

const MODE_LABEL: Record<string, string> = {
  cash: 'Cash', upi: 'UPI', online: 'Online', bank_transfer: 'Bank Transfer', cheque: 'Cheque', card: 'Card',
};

export const todayIst = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Download or print one entry's official PDF (same standard layout as fee receipts). */
export async function deliverEntryPdf(entry: Pick<DeskEntry, '_id' | 'entryNumber'>, action: 'download' | 'print'): Promise<void> {
  const blob = await receiptsCenterApi.entryReceiptBlob(entry._id);
  if (action === 'download') {
    saveBlob(blob, `${entry.entryNumber}.pdf`);
    return;
  }
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) saveBlob(blob, `${entry.entryNumber}.pdf`); // popup blocked → fall back to a download
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Today's saved entries of one kind, each with its own Download / Print buttons. */
export function DeskEntryList({ kind, emptyText, positive }: { kind: DeskEntryKind; emptyText: string; positive?: boolean }) {
  const { data: entries = [], isLoading } = useDeskEntries(kind, todayIst());
  const [busyId, setBusyId] = useState<string | null>(null);

  async function run(entry: DeskEntry, action: 'download' | 'print') {
    setBusyId(`${entry._id}:${action}`);
    try { await deliverEntryPdf(entry, action); } catch { /* surfaced by the download simply not happening; the list stays usable */ }
    finally { setBusyId(null); }
  }

  if (isLoading) return <p className="text-xs text-[#55607A] py-8 text-center">Loading…</p>;
  if (!entries.length) return <p className="text-xs text-[#55607A] py-8 text-center">{emptyText}</p>;

  return (
    <div className="space-y-1">
      {entries.map((e) => (
        <div key={e._id} className="flex items-center gap-2 py-2 border-b last:border-b-0 border-[#E8E2D6]/60">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-[#1B2A4E] truncate">{e.party}</div>
            <div className="text-[11px] text-[#55607A] truncate">{e.entryNumber} · {e.category} · {MODE_LABEL[e.paymentMode] ?? e.paymentMode}</div>
          </div>
          <div className={`text-sm font-bold shrink-0 ${positive ? 'text-emerald-600' : 'text-[#1B2A4E]'}`}>{positive ? '+' : ''}{fmt(e.amount)}</div>
          <button
            type="button" title="Print" onClick={() => void run(e, 'print')} disabled={busyId !== null}
            className="w-8 h-8 rounded-lg border border-[#E8E2D6] hover:bg-[#FBF8F3] disabled:opacity-50 flex items-center justify-center text-[#55607A] cursor-pointer shrink-0"
          >
            {busyId === `${e._id}:print` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button" title="Download PDF" onClick={() => void run(e, 'download')} disabled={busyId !== null}
            className="w-8 h-8 rounded-lg border border-[#E8E2D6] hover:bg-[#FBF8F3] disabled:opacity-50 flex items-center justify-center text-[#55607A] cursor-pointer shrink-0"
          >
            {busyId === `${e._id}:download` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          </button>
        </div>
      ))}
    </div>
  );
}
