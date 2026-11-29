import { apiClient, extractErrorMessage } from '@/services/api';
import type { GeneratedPaper, Worksheet } from '@schoolos/types';

export type PrintRequestKind = 'worksheet' | 'paper';
export type PrintRequestStatus = 'pending' | 'printed' | 'cancelled';

export interface PrintRequest {
  _id: string;
  kind: PrintRequestKind;
  refId: string;
  title: string;
  className: string;
  subject: string;
  copies: number;
  note?: string;
  status: PrintRequestStatus;
  requestedById: string;
  requestedByName: string;
  printedByName?: string;
  printedAt?: string;
  createdAt: string;
}

export interface PrintRequestList {
  data: PrintRequest[];
  pending: number;
  total: number;
}

export type PrintRequestDocument =
  | { kind: 'worksheet'; request: PrintRequest; document: Worksheet }
  | { kind: 'paper'; request: PrintRequest; document: GeneratedPaper };

const BASE = '/print-requests';

export const printRequestApi = {
  send: async (payload: { kind: PrintRequestKind; refId: string; copies: number; note?: string }): Promise<PrintRequest> => {
    try {
      const res = await apiClient.post<{ data: PrintRequest }>(BASE, payload);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  list: async (params: { status?: PrintRequestStatus; limit?: number } = {}): Promise<PrintRequestList> => {
    try {
      const res = await apiClient.get<{ data: PrintRequest[]; pending: number; meta: { total: number } }>(BASE, { params });
      return { data: res.data.data, pending: res.data.pending, total: res.data.meta.total };
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  getDocument: async (id: string): Promise<PrintRequestDocument> => {
    try {
      const res = await apiClient.get<{ data: PrintRequestDocument }>(`${BASE}/${id}/document`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  markPrinted: async (id: string): Promise<PrintRequest> => {
    try {
      const res = await apiClient.patch<{ data: PrintRequest }>(`${BASE}/${id}/printed`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  cancel: async (id: string): Promise<PrintRequest> => {
    try {
      const res = await apiClient.patch<{ data: PrintRequest }>(`${BASE}/${id}/cancel`);
      return res.data.data;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },
};
