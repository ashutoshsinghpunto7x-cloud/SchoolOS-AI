import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { receiptsCenterApi, type CreateDeskEntryPayload, type DeskEntryKind } from '../api/receipts-center.api';

export const receiptsCenterKeys = {
  all: ['receipts-center'] as const,
  entries: (kind: DeskEntryKind, day: string) => ['receipts-center', 'entries', kind, day] as const,
  summary: (from: string, to: string) => ['receipts-center', 'summary', from, to] as const,
};

/** Entries for one kind on a given IST day (default today) — the desk's "Today's entries" list. */
export const useDeskEntries = (kind: DeskEntryKind, day: string) =>
  useQuery({
    queryKey: receiptsCenterKeys.entries(kind, day),
    queryFn: () => receiptsCenterApi.listEntries({ kind, from: day, to: day }),
    staleTime: 15_000,
  });

export const useCreateDeskEntry = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateDeskEntryPayload) => receiptsCenterApi.createEntry(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: receiptsCenterKeys.all }),
  });
};

export const usePeriodSummary = (from: string, to: string) =>
  useQuery({
    queryKey: receiptsCenterKeys.summary(from, to),
    queryFn: () => receiptsCenterApi.getSummary(from, to),
    enabled: Boolean(from && to && from <= to),
    staleTime: 20_000,
  });
