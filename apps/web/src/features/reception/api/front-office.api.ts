import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  ApiResponse, CreateDeskRegisterEntryPayload, DeskRegisterEntry, DeskRegisterKind, FrontOfficeBusRoute,
  FrontOfficeContact, FrontOfficeStudentSummary, PaginatedResponse, SaveFrontOfficeContactPayload,
} from '@schoolos/types';

const BASE = '/front-office';

async function unwrap<T>(request: Promise<{ data: T }>): Promise<T> {
  try {
    return (await request).data;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}
const unwrapData = async <T>(request: Promise<{ data: ApiResponse<T> }>): Promise<T> => (await unwrap(request)).data as T;

export const frontOfficeApi = {
  listContacts: () => unwrapData(apiClient.get<ApiResponse<FrontOfficeContact[]>>(`${BASE}/contacts`)),
  saveContact: (payload: SaveFrontOfficeContactPayload, id?: string) =>
    unwrapData(id
      ? apiClient.patch<ApiResponse<FrontOfficeContact>>(`${BASE}/contacts/${id}`, payload)
      : apiClient.post<ApiResponse<FrontOfficeContact>>(`${BASE}/contacts`, payload)),
  deleteContact: (id: string) => unwrapData(apiClient.delete<ApiResponse<null>>(`${BASE}/contacts/${id}`)),

  listRegister: (kind: DeskRegisterKind, status?: 'open' | 'done') =>
    unwrap(apiClient.get<PaginatedResponse<DeskRegisterEntry>>(`${BASE}/register/${kind}`, { params: { status } })),
  addRegisterEntry: (kind: DeskRegisterKind, payload: CreateDeskRegisterEntryPayload) =>
    unwrapData(apiClient.post<ApiResponse<DeskRegisterEntry>>(`${BASE}/register/${kind}`, payload)),
  markRegisterDone: (kind: DeskRegisterKind, id: string, doneNote?: string) =>
    unwrapData(apiClient.patch<ApiResponse<DeskRegisterEntry>>(`${BASE}/register/${kind}/${id}/done`, { doneNote })),
  deleteRegisterEntry: (kind: DeskRegisterKind, id: string) =>
    unwrapData(apiClient.delete<ApiResponse<null>>(`${BASE}/register/${kind}/${id}`)),

  getStudentSummary: (studentId: string) =>
    unwrapData(apiClient.get<ApiResponse<FrontOfficeStudentSummary>>(`${BASE}/students/${studentId}/summary`)),
  listBusRoutes: () => unwrapData(apiClient.get<ApiResponse<FrontOfficeBusRoute[]>>(`${BASE}/bus-routes`)),
};
