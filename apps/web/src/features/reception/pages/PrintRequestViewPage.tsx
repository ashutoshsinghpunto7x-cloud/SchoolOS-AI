import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Printer, Loader2, CheckCircle2 } from 'lucide-react';
import { PrintPortal } from '@/components/exam-paper/PrintPortal';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { WorksheetDocument } from '@/features/worksheet-generator/components/WorksheetDocument';
import { PaperDocument } from '@/features/question-bank/components/PaperDocument';
import { usePrintRequestDocument, useMarkPrinted } from '@/features/print-requests/hooks/usePrintRequests';

export function PrintRequestViewPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [printing, setPrinting] = useState(false);
  const { data, isLoading, error } = usePrintRequestDocument(id);
  const { data: schoolSettings } = useSchoolSettings();
  const markPrinted = useMarkPrinted();

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#FBF8F3] p-6 text-center">
        <p className="text-sm text-red-600">{error instanceof Error ? error.message : 'Could not load this document.'}</p>
        <button type="button" onClick={() => navigate(-1)} className="text-sm font-semibold text-[#254A9A]">Back to inbox</button>
      </div>
    );
  }
  if (isLoading || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FBF8F3]">
        <Loader2 className="w-6 h-6 text-[#254A9A] animate-spin" />
      </div>
    );
  }

  const { request } = data;
  const doc = data.kind === 'worksheet'
    ? <WorksheetDocument worksheet={data.document} schoolSettings={schoolSettings} />
    : <PaperDocument paper={data.document} schoolSettings={schoolSettings} />;

  async function handleMarkPrinted() {
    try {
      await markPrinted.mutateAsync(id);
      toast.success('Marked as printed');
      navigate('/reception/print-inbox');
    } catch (err) {
      toast.error('Could not update', { description: err instanceof Error ? err.message : undefined });
    }
  }

  return (
    <div className="min-h-screen bg-[#F0F1F5] dark:bg-transparent">
      <div className="print:hidden sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-gray-100 px-5 py-3 flex items-center gap-3 flex-wrap">
        <button onClick={() => navigate('/reception/print-inbox')} type="button" className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900">
          <ArrowLeft className="w-4 h-4" /> Inbox
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-gray-900 truncate">{request.title}</p>
          <p className="text-[11px] text-gray-500">
            From {request.requestedByName} · {request.copies} cop{request.copies === 1 ? 'y' : 'ies'}{request.note ? ` · ${request.note}` : ''}
          </p>
        </div>
        <button type="button" onClick={() => setPrinting(true)} className="h-9 px-3.5 rounded-lg bg-[#1C2B4A] text-white text-xs font-semibold flex items-center gap-1.5">
          <Printer className="w-3.5 h-3.5" /> Print
        </button>
        {request.status === 'pending' && (
          <button
            type="button" onClick={handleMarkPrinted} disabled={markPrinted.isPending}
            className="h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60"
          >
            {markPrinted.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Mark as printed
          </button>
        )}
      </div>

      <div className="py-8 overflow-x-auto">
        <div className="shadow-sm mx-auto" style={{ width: 'fit-content' }}>{doc}</div>
      </div>

      {printing && <PrintPortal onDone={() => setPrinting(false)}>{doc}</PrintPortal>}
    </div>
  );
}
