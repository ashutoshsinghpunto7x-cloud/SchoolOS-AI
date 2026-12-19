import { useQuery } from '@tanstack/react-query';
import { parentWorkspaceApi } from '../api/parent-workspace.api';

export const useContacts = (childId?: string) =>
  useQuery({
    queryKey: ['parent-contacts', childId],
    queryFn: () => parentWorkspaceApi.getContacts(childId!),
    enabled: !!childId,
    staleTime: 10 * 60_000,
  });
