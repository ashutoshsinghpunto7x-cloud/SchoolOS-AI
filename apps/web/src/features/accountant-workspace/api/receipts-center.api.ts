import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse } from '@schoolos/types';

const BASE = '/receipts-center';

export type DeskEntryKind = 'voucher' | 'other_receipt';
export type DeskPaymentMode = 'cash' | 'upi' | 'online' | 'bank_transfer' | 'cheque' | 'card';

export const DESK_PAYMENT_MODE_OPTIONS: { value: DeskPaymentMode; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'online', label: 'Online / Net banking' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'card', label: 'Card' },
];

export interface DeskEntry {
  _id: string;
  kind: DeskEntryKind;
  entryNumber: string;
  party: string;
  category: string;
  remarks?: string;
  amount: number;
  paymentMode: DeskPaymentMode;
  referenceNumber?: string;
  entryDate: string;
  recordedByName: string;
  createdAt: string;
}

export interface CreateDeskEntryPayload {
  kind: DeskEntryKind;
  party: string;
  category: string;
  remarks?: string;
  amount: number;
  paymentMode: DeskPaymentMode;
  referenceNumber?: string;
  entryDate?: string;
}

export interface SummaryBucket { key: string; label: string; count: number; amount: number }

export interface SummaryRow {
  kind: 'fee' | 'other' | 'voucher';
  id: string;
  number: string;
  date: string;
  party: string;
  detail: string;
  mode: string;
  modeLabel: string;
  amount: number;
}

export interface PeriodSummary {
  from: string;
  to: string;
  counts: { fee: number; other: number; voucher: number; receipts: number };
  totals: { feeCollected: number; otherReceived: number; totalIncome: number; vouchersPaid: number; net: number };
  byMode: SummaryBucket[];
  rows: SummaryRow[];
}

export type PackParts = 'both' | 'report' | 'receipts';

/** Saves a Blob as a file download. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The API returns JSON errors even for blob requests — read the message out of the blob. */
async function blobError(err: unknown): Promise<Error> {
  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text()) as { message?: string };
      if (parsed.message) return new Error(parsed.message);
    } catch { /* not JSON — fall through */ }
  }
  return new Error(extractErrorMessage(err));
}

export const receiptsCenterApi = {
  async createEntry(payload: CreateDeskEntryPayload): Promise<DeskEntry> {
    try {
      const res = await apiClient.post<ApiResponse<DeskEntry>>(`${BASE}/entries`, payload);
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async listEntries(params: { kind?: DeskEntryKind; from?: string; to?: string; limit?: number } = {}): Promise<DeskEntry[]> {
    try {
      const res = await apiClient.get<ApiResponse<DeskEntry[]>>(`${BASE}/entries`, { params });
      return res.data.data ?? [];
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async entryReceiptBlob(id: string): Promise<Blob> {
    try {
      const res = await apiClient.get(`${BASE}/entries/${id}/receipt.pdf`, { responseType: 'blob' });
      return res.data as Blob;
    } catch (err) { throw await blobError(err); }
  },

  async getSummary(from: string, to: string): Promise<PeriodSummary> {
    try {
      const res = await apiClient.get<ApiResponse<PeriodSummary>>(`${BASE}/summary`, { params: { from, to } });
      return res.data.data!;
    } catch (err) { throw new Error(extractErrorMessage(err)); }
  },

  async packBlob(from: string, to: string, parts: PackParts): Promise<Blob> {
    try {
      const res = await apiClient.get(`${BASE}/pack.pdf`, { params: { from, to, parts }, responseType: 'blob', timeout: 120_000 });
      return res.data as Blob;
    } catch (err) { throw await blobError(err); }
  },
};
