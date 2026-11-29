import { useState } from 'react';
import { toast } from 'sonner';
import { Send, Loader2, X } from 'lucide-react';
import { useSendToFrontDesk } from '../hooks/usePrintRequests';
import type { PrintRequestKind } from '../api/print-request.api';

/** One-tap "send to front desk for printing" for a saved worksheet / paper —
 *  asks only for copies + an optional note, so teachers don't have to walk
 *  over (or queue at the head's office) to get something printed. */
export function SendToFrontDeskButton({ kind, refId }: { kind: PrintRequestKind; refId: string }) {
  const [open, setOpen] = useState(false);
  const [copies, setCopies] = useState(1);
  const [note, setNote] = useState('');
  const send = useSendToFrontDesk();

  async function handleSend() {
    try {
      await send.mutateAsync({ kind, refId, copies, note: note.trim() || undefined });
      toast.success('Sent to the front desk', { description: 'They will print it and hand it over.' });
      setOpen(false);
      setNote('');
    } catch (err) {
      toast.error('Could not send', { description: err instanceof Error ? err.message : undefined });
    }
  }

  return (
    <>
      <button
        type="button" onClick={() => setOpen(true)}
        className="h-9 px-3.5 rounded-lg bg-[#254A9A] text-white text-xs font-semibold flex items-center gap-1.5"
      >
        <Send className="w-3.5 h-3.5" /> Send to Front Desk
      </button>

      {open && (
        <div className="print:hidden fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#1B2A4E]">Send to Front Desk</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close"><X className="w-4 h-4 text-gray-400" /></button>
            </div>
            <p className="text-xs text-gray-500">The front desk will print this and give it to you. No need to come and ask.</p>
            <label className="block">
              <span className="text-xs font-semibold text-gray-600">Number of copies</span>
              <input
                type="number" min={1} max={500} value={copies}
                onChange={(e) => setCopies(Math.min(500, Math.max(1, Number(e.target.value) || 1)))}
                className="mt-1 w-full h-10 px-3 rounded-lg border border-gray-200 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-gray-600">Note (optional)</span>
              <textarea
                value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500}
                placeholder="e.g. needed by 10 AM, Class 6A, double-sided"
                className="mt-1 w-full p-2.5 rounded-lg border border-gray-200 text-sm resize-none"
              />
            </label>
            <button
              type="button" onClick={handleSend} disabled={send.isPending}
              className="w-full h-10 rounded-lg bg-[#254A9A] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {send.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send
            </button>
          </div>
        </div>
      )}
    </>
  );
}
