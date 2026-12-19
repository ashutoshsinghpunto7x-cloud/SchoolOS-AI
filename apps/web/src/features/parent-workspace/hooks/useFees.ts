import { useQuery } from '@tanstack/react-query';
import { parentWorkspaceApi } from '../api/parent-workspace.api';

export const feesKey = ['parent-fees'] as const;

/** Dues and past payments of the whole family. */
export const useFees = () => useQuery({ queryKey: feesKey, queryFn: parentWorkspaceApi.getFees });
