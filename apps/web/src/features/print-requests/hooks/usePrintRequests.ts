import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { printRequestApi, type PrintRequestKind, type PrintRequestStatus } from '../api/print-request.api';

const KEY = ['print-requests'] as const;

export const usePrintRequests = (status?: PrintRequestStatus, enabled = true) =>
  useQuery({
    queryKey: [...KEY, 'list', status ?? 'all'],
    queryFn: () => printRequestApi.list({ status, limit: 100 }),
    placeholderData: keepPreviousData,
    enabled,
    // New sends from teachers show up without the front desk refreshing.
    refetchInterval: 20_000,
  });

export const usePrintRequestDocument = (id: string) =>
  useQuery({ queryKey: [...KEY, 'doc', id], queryFn: () => printRequestApi.getDocument(id), enabled: !!id });

export const useSendToFrontDesk = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { kind: PrintRequestKind; refId: string; copies: number; note?: string }) => printRequestApi.send(p),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
};

export const useMarkPrinted = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => printRequestApi.markPrinted(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
};

export const useCancelPrintRequest = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => printRequestApi.cancel(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
};
