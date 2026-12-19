import { apiClient, extractErrorMessage } from '@/services/api';
import type { AccountantHomeData, ApiResponse, CreateFeeInvoicePayload, FeeInvoiceResult } from '@schoolos/types';

const BASE = '/accountant-workspace';

export interface FeeReminderPayload { studentIds: string[]; dueBefore: string }

const unwrap = async <T>(request: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    return (await request).data.data as T;
  } catch (err) { throw new Error(extractErrorMessage(err)); }
};

export const accountantHomeApi = {
  getHome: () => unwrap<AccountantHomeData>(apiClient.get(`${BASE}/home`)),

  /** One PDF with a receipt for every payment, two to an A4 page. */
  async receiptsPdf(paymentIds: string[]): Promise<Blob> {
    try {
      const res = await apiClient.post(`${BASE}/receipts/print`, { paymentIds }, { responseType: 'blob', timeout: 120_000 });
      return res.data as Blob;
    } catch (err) {
      // Errors arrive as JSON inside the blob.
      const data = (err as { response?: { data?: unknown } })?.response?.data;
      const message = data instanceof Blob
        ? await data.text().then((t) => (JSON.parse(t) as { message?: string }).message).catch(() => undefined)
        : undefined;
      throw new Error(message ?? extractErrorMessage(err));
    }
  },

  markReceiptsGiven: (paymentIds: string[], given: boolean) =>
    unwrap<null>(apiClient.post(`${BASE}/receipts/given`, { paymentIds, given })),

  createFeeInvoice: (payload: CreateFeeInvoicePayload) =>
    unwrap<FeeInvoiceResult>(apiClient.post(`${BASE}/fee-invoices`, payload)),

  sendFeeReminders: (payload: FeeReminderPayload) =>
    unwrap<{ totalStudents: number }>(apiClient.post('/communication/fees/send', payload)),
};
