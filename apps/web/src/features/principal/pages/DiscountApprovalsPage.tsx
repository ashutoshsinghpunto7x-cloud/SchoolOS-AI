import { useState } from 'react';
import { toast } from 'sonner';
import { Check, X, Loader2, BadgePercent } from 'lucide-react';
import { PageContainer } from '@/components/workspace/PageContainer';
import { WorkspaceHeader } from '@/components/workspace/WorkspaceHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { usePendingDiscounts, useApproveDiscountRequest, useRejectDiscountRequest } from '@/features/fees/hooks/useFeeStructure';
import { useLanguage } from '@/context/LanguageContext';
import type { FeeDiscountRequest } from '@schoolos/types';

const fmt = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

function DiscountCard({ request }: { request: FeeDiscountRequest }) {
  const { t } = useLanguage();
  const [showRejectNote, setShowRejectNote] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  // Money changes on approval, so the first tap only shows what will change.
  const [confirmApprove, setConfirmApprove] = useState(false);
  const approve = useApproveDiscountRequest();
  const reject = useRejectDiscountRequest();
  const isPending = approve.isPending || reject.isPending;

  async function handleApprove() {
    if (!confirmApprove) { setConfirmApprove(true); setShowRejectNote(false); return; }
    try {
      await approve.mutateAsync({ id: request._id });
      toast.success(`Approved — ${request.studentName}'s discount has been applied.`);
    } catch (err) {
      toast.error('Failed to approve', { description: err instanceof Error ? err.message : undefined });
    }
  }

  async function handleReject() {
    try {
      await reject.mutateAsync({ id: request._id, payload: { reviewNote: reviewNote.trim() || undefined } });
      toast.success('Discount request rejected');
    } catch (err) {
      toast.error('Failed to reject', { description: err instanceof Error ? err.message : undefined });
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <p className="text-base font-bold text-gray-900 truncate">{request.studentName}</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {t('discountApprovals.class')} {request.class}-{request.section} · {t('discountApprovals.requestedBy')}{' '}
            <span className="font-semibold text-gray-600">{request.requestedByName}</span>
          </p>
        </div>
        <p className="text-lg font-bold text-emerald-600 shrink-0">{fmt(request.requestedAmount)}</p>
      </div>

      <p className="text-sm text-gray-600 mb-4">{request.reason}</p>

      {confirmApprove && (
        <p className="mb-3 px-3 py-2 rounded-xl bg-emerald-50 text-xs text-emerald-800">
          {fmt(request.requestedAmount)} off the monthly tuition fee for {request.studentName}: applied to unpaid tuition now and to every future month. Other fees are not changed. Tap Approve again to confirm.
        </p>
      )}

      {showRejectNote && (
        <textarea
          value={reviewNote}
          onChange={(e) => setReviewNote(e.target.value)}
          placeholder={t('discountApprovals.notePlaceholder')}
          rows={2}
          className="w-full mb-3 px-3 py-2 rounded-xl border border-gray-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-red-500/20"
        />
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleApprove}
          disabled={isPending}
          className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {approve.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          {confirmApprove ? `${t('leaveApprovals.approve')} ${fmt(request.requestedAmount)}/month` : t('leaveApprovals.approve')}
        </button>
        <button
          type="button"
          onClick={() => {
            if (showRejectNote) { void handleReject(); return; }
            setConfirmApprove(false);
            setShowRejectNote(true);
          }}
          disabled={isPending}
          className="flex-1 h-10 rounded-xl bg-red-50 hover:bg-red-100 disabled:opacity-50 text-red-600 text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          {reject.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
          {showRejectNote ? t('leaveApprovals.confirmReject') : t('leaveApprovals.reject')}
        </button>
      </div>
    </div>
  );
}

export const DiscountApprovalsPage = () => {
  const { t } = useLanguage();
  const { data: requests, isLoading } = usePendingDiscounts();

  return (
    <PageContainer>
      <WorkspaceHeader
        title={t('discountApprovals.title')}
        subtitle={t('discountApprovals.subtitle')}
        backTo="/principal"
        backLabel={t('leaveApprovals.backLabel')}
      />

      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white rounded-2xl border border-gray-100 shadow-sm h-40 animate-pulse" />
          ))}
        </div>
      ) : !requests?.length ? (
        <EmptyState icon={BadgePercent} title={t('discountApprovals.emptyTitle')} description={t('discountApprovals.emptyDesc')} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {requests.map((r) => (
            <DiscountCard key={r._id} request={r} />
          ))}
        </div>
      )}
    </PageContainer>
  );
};
