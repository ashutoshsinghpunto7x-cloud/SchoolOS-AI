import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  AcademicsBundle, AttendanceBundle, ContactsBundle, FeesBundle, ParentWorkspaceBundle,
  PaymentOrder, PaymentResult, ReportCardBundle, SchoolFeedBundle,
} from '../types';

const BASE = '/parent-workspace';

async function call<T>(request: Promise<{ data: { data?: T } }>): Promise<T> {
  try {
    return (await request).data.data as T;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export const parentWorkspaceApi = {
  getWorkspace: (childId?: string) =>
    call<ParentWorkspaceBundle>(apiClient.get(BASE, { params: childId ? { childId } : undefined })),
  getAcademics: (childId: string) =>
    call<AcademicsBundle>(apiClient.get(`${BASE}/academics`, { params: { childId } })),
  getAttendance: (childId: string, month?: string) =>
    call<AttendanceBundle>(apiClient.get(`${BASE}/attendance`, { params: { childId, month } })),
  getFeed: (childId: string) =>
    call<SchoolFeedBundle>(apiClient.get(`${BASE}/feed`, { params: { childId } })),
  getContacts: (childId: string) =>
    call<ContactsBundle>(apiClient.get(`${BASE}/contacts`, { params: { childId } })),
  getReportCard: (childId: string) =>
    call<ReportCardBundle>(apiClient.get(`${BASE}/report-card`, { params: { childId } })),
  setHomeworkDone: (childId: string, postId: string, done: boolean) =>
    call<null>(apiClient.put(`${BASE}/homework/${postId}/done`, { childId, done })),
  ask: (childId: string, question: string, language: 'hi' | 'en') =>
    call<{ text: string }>(apiClient.post(`${BASE}/ai/ask`, { childId, question, language })).then((r) => r.text),

  getFees: () => call<FeesBundle>(apiClient.get(`${BASE}/fees`)),
  createPaymentOrder: (payload: { feeIds: string[]; amount?: number }) =>
    call<PaymentOrder>(apiClient.post(`${BASE}/fees/order`, payload)),
  verifyPayment: (payload: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
    call<PaymentResult>(apiClient.post(`${BASE}/fees/verify`, payload)),
  async getReceipt(paymentId: string): Promise<Blob> {
    try {
      return (await apiClient.get<Blob>(`${BASE}/receipts/${paymentId}`, { responseType: 'blob' })).data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },

  setLanguage: (language: 'hi' | 'en') => call<unknown>(apiClient.patch('/users/me/language', { language })),
};
