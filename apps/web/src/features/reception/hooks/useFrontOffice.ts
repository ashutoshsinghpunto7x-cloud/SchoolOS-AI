import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateDeskRegisterEntryPayload, DeskRegisterKind, SaveFrontOfficeContactPayload } from '@schoolos/types';
import { frontOfficeApi } from '../api/front-office.api';

const keys = {
  contacts: ['front-office', 'contacts'] as const,
  register: (kind: DeskRegisterKind) => ['front-office', 'register', kind] as const,
  student:  (id: string) => ['front-office', 'student', id] as const,
  buses:    ['front-office', 'bus-routes'] as const,
};

export const useFrontOfficeContacts = () =>
  useQuery({ queryKey: keys.contacts, queryFn: frontOfficeApi.listContacts, staleTime: 60_000 });

export const useSaveContact = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: SaveFrontOfficeContactPayload }) => frontOfficeApi.saveContact(payload, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.contacts }),
  });
};

export const useDeleteContact = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: frontOfficeApi.deleteContact,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.contacts }),
  });
};

export const useDeskRegister = (kind: DeskRegisterKind, status?: 'open' | 'done') =>
  useQuery({
    queryKey: [...keys.register(kind), status ?? 'all'],
    queryFn: () => frontOfficeApi.listRegister(kind, status),
  });

export const useAddRegisterEntry = (kind: DeskRegisterKind) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateDeskRegisterEntryPayload) => frontOfficeApi.addRegisterEntry(kind, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.register(kind) }),
  });
};

export const useMarkRegisterDone = (kind: DeskRegisterKind) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, doneNote }: { id: string; doneNote?: string }) => frontOfficeApi.markRegisterDone(kind, id, doneNote),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.register(kind) }),
  });
};

export const useDeleteRegisterEntry = (kind: DeskRegisterKind) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => frontOfficeApi.deleteRegisterEntry(kind, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.register(kind) }),
  });
};

export const useStudentSummary = (studentId: string | undefined) =>
  useQuery({
    queryKey: keys.student(studentId ?? ''),
    queryFn: () => frontOfficeApi.getStudentSummary(studentId!),
    enabled: !!studentId,
    staleTime: 60_000,
  });

export const useBusRoutes = () => useQuery({ queryKey: keys.buses, queryFn: frontOfficeApi.listBusRoutes });
