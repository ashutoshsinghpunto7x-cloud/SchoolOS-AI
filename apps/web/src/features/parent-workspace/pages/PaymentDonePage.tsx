import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Check, Download, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, CARD, Page, ScreenHeader } from '../components/ui';
import { useSaveReceipts } from '../hooks/useReceipt';
import { useParentLang } from '../lib/ParentLangContext';
import type { PaymentResult } from '../types';

export function PaymentDonePage() {
  const navigate = useNavigate();
  const paid = useLocation().state as PaymentResult | null;
  const { t } = useParentLang();
  const { saveReceipts, isSaving } = useSaveReceipts();
  if (!paid?.amount) return <Navigate to="/parent/fees" replace />;

  return (
    <>
      <ScreenHeader title={t('भुगतान', 'Payment')} />
      <Page className="pt-16">
        <section className={cn(CARD, 'px-4 py-7 text-center')}>
          <span className="mx-auto w-[76px] h-[76px] rounded-full bg-[#16713F] text-white flex items-center justify-center">
            <Check className="w-10 h-10" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <p className="text-[34px] leading-tight font-semibold mt-4 mb-0 tabular-nums">₹{paid.amount.toLocaleString('en-IN')}</p>
          <p role="status" className="text-lg font-semibold text-[#16713F] m-0">{t('भुगतान हो गया', 'Payment done')}</p>
          <p className="text-[15px] text-[#55607A] mt-1.5 mb-0">{t('छपी हुई रसीद स्कूल कार्यालय से ले लें।', 'Collect the printed receipt from the school office.')}</p>
        </section>
        {paid.paymentIds.length > 0 && (
          <Button disabled={isSaving} onClick={() => saveReceipts(paid.paymentIds)}>
            {isSaving ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> : <Download className="w-5 h-5" aria-hidden="true" />}
            {t('रसीद सेव करें', 'Save receipt')}
          </Button>
        )}
        <Button tone="light" onClick={() => navigate('/parent', { replace: true })}>{t('होम पर जाएँ', 'Go to home')}</Button>
      </Page>
    </>
  );
}
