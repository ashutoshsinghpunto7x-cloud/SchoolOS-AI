import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usageApi, type UsageFilter, type WhatsAppMessageFilter } from '../api/usageApi';

const REFRESH_MS = 60_000;

export const useAiUsage = (f: UsageFilter) =>
  useQuery({ queryKey: ['ops', 'usage', 'ai', f], queryFn: () => usageApi.ai(f), refetchInterval: REFRESH_MS, placeholderData: keepPreviousData });

export const useWhatsAppUsage = (f: UsageFilter) =>
  useQuery({ queryKey: ['ops', 'usage', 'whatsapp', f], queryFn: () => usageApi.whatsapp(f), refetchInterval: REFRESH_MS, placeholderData: keepPreviousData });

export const useWhatsAppMessages = (f: WhatsAppMessageFilter) =>
  useQuery({ queryKey: ['ops', 'usage', 'whatsapp-messages', f], queryFn: () => usageApi.messages(f), refetchInterval: REFRESH_MS, placeholderData: keepPreviousData });

export function useSetAiLimit() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ scope, dailyUsd }: { scope: string; dailyUsd: number | null }) => usageApi.setLimit(scope, dailyUsd),
    onSuccess: () => client.invalidateQueries({ queryKey: ['ops', 'usage', 'ai'] }),
  });
}
