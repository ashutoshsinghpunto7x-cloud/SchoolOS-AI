import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FinanceOpeningBalance } from '@schoolos/types';
import { financeReportsApi } from '../api/finance-reports.api';

export const financeReportKeys = {
  all: ['finance-reports'] as const,
  monthly: (month: string) => [...financeReportKeys.all, 'monthly', month] as const,
  incomeExpenditure: (from: string, to: string) => [...financeReportKeys.all, 'ie', from, to] as const,
  balanceSheet: (asOf: string) => [...financeReportKeys.all, 'balance-sheet', asOf] as const,
  opening: () => [...financeReportKeys.all, 'opening'] as const,
};

const STALE = 60_000;

export const useMonthlyFinanceReport = (month: string, enabled = true) =>
  useQuery({
    queryKey: financeReportKeys.monthly(month),
    queryFn: () => financeReportsApi.monthly(month),
    enabled: enabled && /^\d{4}-\d{2}$/.test(month),
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });

export const useIncomeExpenditureReport = (from: string, to: string, enabled = true) =>
  useQuery({
    queryKey: financeReportKeys.incomeExpenditure(from, to),
    queryFn: () => financeReportsApi.incomeExpenditure(from, to),
    enabled: enabled && !!from && !!to && from <= to,
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });

export const useBalanceSheetReport = (asOf: string, enabled = true) =>
  useQuery({
    queryKey: financeReportKeys.balanceSheet(asOf),
    queryFn: () => financeReportsApi.balanceSheet(asOf),
    enabled: enabled && !!asOf,
    staleTime: STALE,
    placeholderData: keepPreviousData,
  });

export const useFinanceOpening = (enabled = true) =>
  useQuery({ queryKey: financeReportKeys.opening(), queryFn: financeReportsApi.getOpening, enabled, staleTime: STALE });

export const useSetFinanceOpening = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: FinanceOpeningBalance) => financeReportsApi.setOpening(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: financeReportKeys.all }),
  });
};
