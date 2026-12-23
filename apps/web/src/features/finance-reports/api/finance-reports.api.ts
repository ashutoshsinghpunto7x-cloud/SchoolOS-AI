import { apiClient, extractErrorMessage } from '@/services/api';
import type {
  ApiResponse, FinanceBalanceSheetReport, FinanceIncomeExpenditureReport, FinanceMonthlyReport, FinanceOpeningBalance,
} from '@schoolos/types';

const BASE = '/finance-reports';

const unwrap = async <T>(request: Promise<{ data: ApiResponse<T> }>): Promise<T> => {
  try {
    return (await request).data.data as T;
  } catch (err) { throw new Error(extractErrorMessage(err)); }
};

export const financeReportsApi = {
  monthly: (month: string) =>
    unwrap<FinanceMonthlyReport>(apiClient.get(`${BASE}/monthly`, { params: { month } })),
  incomeExpenditure: (from: string, to: string) =>
    unwrap<FinanceIncomeExpenditureReport>(apiClient.get(`${BASE}/income-expenditure`, { params: { from, to } })),
  balanceSheet: (asOf: string) =>
    unwrap<FinanceBalanceSheetReport>(apiClient.get(`${BASE}/balance-sheet`, { params: { asOf } })),
  getOpening: () => unwrap<FinanceOpeningBalance | null>(apiClient.get(`${BASE}/opening-balance`)),
  setOpening: (body: FinanceOpeningBalance) =>
    unwrap<FinanceOpeningBalance>(apiClient.put(`${BASE}/opening-balance`, body)),
};
