import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { AccountantHomeData, CreateFeeInvoicePayload } from '@schoolos/types';
import { accountantHomeApi, type FeeReminderPayload } from '../api/accountant-home.api';
import { printPdf } from '../lib/print-pdf';

// Sits under ['accountant-workspace'], which fee payments already refresh.
const homeKey = ['accountant-workspace', 'home'] as const;

export const useAccountantHome = () =>
  useQuery({
    queryKey: homeKey,
    queryFn: accountantHomeApi.getHome,
    // Parents pay online while this page sits open on the fee counter.
    staleTime: 0,
    refetchInterval: 60_000,
  });

export const useRefreshHome = () => {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: homeKey }), [qc]);
};

export const useCreateFeeInvoice = () =>
  useMutation({ mutationFn: (payload: CreateFeeInvoicePayload) => accountantHomeApi.createFeeInvoice(payload) });

export const useSendFeeReminders = () =>
  useMutation({
    mutationFn: (payload: FeeReminderPayload) => accountantHomeApi.sendFeeReminders(payload),
    onSuccess: (r) => {
      if (r.totalStudents === 0) toast.info('Nobody owes this any more, so nothing was sent.');
      else toast.success(`Sending to ${r.totalStudents} ${r.totalStudents === 1 ? 'parent' : 'parents'} on WhatsApp`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

/** Prints fee receipts and takes them off the "Receipts to give" list, with an undo. */
export function usePrintReceipts() {
  const qc = useQueryClient();
  const [printing, setPrinting] = useState<string | null>(null);

  const setGiven = useCallback(async (ids: string[], given: boolean) => {
    await accountantHomeApi.markReceiptsGiven(ids, given);
    await qc.invalidateQueries({ queryKey: homeKey });
  }, [qc]);

  const print = useCallback(async (key: string, ids: string[], opts: { toGive?: boolean } = {}) => {
    setPrinting(key);
    try {
      await printPdf(await accountantHomeApi.receiptsPdf(ids));
      const listed = opts.toGive ?? qc.getQueryData<AccountantHomeData>(homeKey)?.receiptsToGive
        .some((r) => r.paymentIds.some((id) => ids.includes(id)));
      if (!listed) return;
      await setGiven(ids, true);
      toast.success('Receipt printed and taken off the list', {
        duration: 8000,
        action: { label: 'Undo', onClick: () => void setGiven(ids, false).catch((e: Error) => toast.error(e.message)) },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not print the receipt');
    } finally {
      setPrinting(null);
    }
  }, [qc, setGiven]);

  return { printing, print };
}
