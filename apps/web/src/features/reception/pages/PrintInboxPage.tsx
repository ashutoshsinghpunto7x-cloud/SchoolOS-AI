import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Printer, Loader2, Inbox } from 'lucide-react';
import { PageContainer } from '@/components/workspace/PageContainer';
import { usePrintRequests } from '@/features/print-requests/hooks/usePrintRequests';
import type { PrintRequestStatus } from '@/features/print-requests/api/print-request.api';

const TABS: { label: string; value: PrintRequestStatus }[] = [
  { label: 'To print', value: 'pending' },
  { label: 'Printed', value: 'printed' },
];

function fmt(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function PrintInboxPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<PrintRequestStatus>('pending');
  const { data, isLoading } = usePrintRequests(tab);
  const rows = data?.data ?? [];

  return (
    <PageContainer>
      <div className="max-w-[900px] mx-auto space-y-5 font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
        <div>
          <h1 className="text-[24px] font-medium text-[#1B2A4E] m-0">Print Inbox</h1>
          <p className="text-sm text-[#55607A] mt-1">Worksheets and question papers teachers have sent for printing.</p>
        </div>

        <div className="flex gap-2">
          {TABS.map((t) => (
            <button
              key={t.value} type="button" onClick={() => setTab(t.value)}
              className={`h-9 px-4 rounded-full text-sm font-semibold border ${tab === t.value ? 'bg-[#254A9A] text-white border-[#254A9A]' : 'bg-white text-[#1B2A4E] border-[#E8E2D6]'}`}
            >
              {t.label}{t.value === 'pending' && data ? ` (${data.pending})` : ''}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 text-[#254A9A] animate-spin" /></div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-[#55607A] bg-white border border-[#E8E2D6] rounded-[18px]">
            <Inbox className="w-8 h-8 mx-auto mb-2 text-[#9AA3B8]" />
            {tab === 'pending' ? 'Nothing waiting to be printed.' : 'No printed requests yet.'}
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map((r) => (
              <div key={r._id} className="bg-white border border-[#E8E2D6] rounded-[18px] p-4 flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#EEF1F8] text-[#254A9A]">
                      {r.kind === 'worksheet' ? 'Worksheet' : 'Question paper'}
                    </span>
                    <span className="text-[11px] text-[#55607A]">{fmt(r.createdAt)}</span>
                  </div>
                  <div className="text-[15px] font-semibold text-[#1B2A4E] truncate mt-1">{r.title}</div>
                  <div className="text-xs text-[#55607A]">
                    From {r.requestedByName} · <b>{r.copies}</b> cop{r.copies === 1 ? 'y' : 'ies'}
                    {r.printedAt && r.printedByName ? ` · printed by ${r.printedByName}, ${fmt(r.printedAt)}` : ''}
                  </div>
                  {r.note && <div className="text-xs text-[#D9822B] mt-1">Note: {r.note}</div>}
                </div>
                <button
                  type="button" onClick={() => navigate(`/reception/print-inbox/${r._id}`)}
                  className="h-9 px-3.5 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <Printer className="w-3.5 h-3.5" /> {r.status === 'pending' ? 'Open & print' : 'Open'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageContainer>
  );
}
