import type { FeeCollectionSummary } from '@schoolos/types';
import { ChevronRight } from 'lucide-react';
import { useMonthlyFinanceReport } from '../hooks/useFinanceReports';

const fmtShort = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(1)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `₹${Math.round(n / 1e3)}k`;
  return `₹${Math.round(n)}`;
};

/**
 * Fee health on the principal's home (F5): what came in this month against
 * last month, what is still owed this academic year, how many fees are
 * overdue, and the class owing most. Opens the financial reports.
 */
export function PrincipalFeeStrip({ fees, onOpen, className = '' }: { fees?: FeeCollectionSummary; onOpen: () => void; className?: string }) {
  const month = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
  const { data: report } = useMonthlyFinanceReport(month);
  const collected = report?.fees.collectedInMonth;
  const lastMonthIncome = report?.previous.income;
  const topClass = report?.fees.topClasses[0];

  const parts: string[] = [];
  if (collected !== undefined) {
    parts.push(`${fmtShort(collected)} collected this month${lastMonthIncome ? ` (${report!.previous.label}: ${fmtShort(lastMonthIncome)} income)` : ''}`);
  }
  if (fees) {
    parts.push(`${fmtShort(fees.totalOutstanding)} outstanding`);
    parts.push(`${fees.overdueCount} overdue`);
  }
  if (topClass) parts.push(`most owed: ${topClass.className}`);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full text-left bg-white border border-[#E8E2D6] rounded-[18px] shadow-xs px-4 py-3 flex items-center gap-3 cursor-pointer hover:shadow-md transition-shadow ${className}`}
    >
      <div className="min-w-0 flex-1">
        <div className="text-[12px] text-[#55607A]">Fees &amp; finance</div>
        <div className="text-[14px] font-semibold text-[#1B2A4E] truncate">
          {parts.length ? parts.join(' · ') : 'Loading…'}
        </div>
      </div>
      <span className="text-[12px] font-semibold text-[#254A9A] shrink-0 hidden sm:inline">Monthly report &amp; balance sheet</span>
      <ChevronRight className="w-4 h-4 text-[#254A9A] shrink-0" />
    </button>
  );
}
