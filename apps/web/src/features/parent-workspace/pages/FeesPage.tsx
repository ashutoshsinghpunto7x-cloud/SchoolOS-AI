import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, Loader2, Phone, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { KidAvatar } from '../components/KidAvatar';
import { Button, CARD, LoadError, Loading, NoChildren, Page, ScreenHeader } from '../components/ui';
import { useContacts } from '../hooks/useContacts';
import { feesKey, useFees } from '../hooks/useFees';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { dayMonth } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';
import { prettyPhone, telLink, tenDigits } from '../lib/phone';
import { openRazorpay } from '../lib/razorpay';
import type { PaymentResult, UnpaidFee } from '../types';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

function FeeRow({ fee, checked, onToggle }: { fee: UnpaidFee; checked: boolean; onToggle?: () => void }) {
  const { children } = useParentWorkspace();
  const { lang, t, both } = useParentLang();
  const names = useNames();
  const index = children.findIndex((c) => c._id === fee.childId);
  const child = children[index];
  const body = (
    <>
      {child && <KidAvatar child={child} index={index} size={44} />}
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{child ? names.first(child) : ''}</span>
        <span className="block text-[15px] text-[#55607A]">{both(fee.label)}</span>
        <span className={cn('block text-sm', fee.overdue ? 'text-[#B3261E] font-medium' : 'text-[#55607A]')}>
          {fee.overdue
            ? t(`${dayMonth(fee.dueDate, lang)} तक भरनी थी`, `Was due on ${dayMonth(fee.dueDate, lang)}`)
            : t(`${dayMonth(fee.dueDate, lang)} तक`, `By ${dayMonth(fee.dueDate, lang)}`)}
        </span>
      </span>
      <span className="text-base font-semibold tabular-nums">{rupees(fee.balance)}</span>
    </>
  );
  if (!onToggle) return <div className="flex items-center gap-3 py-3">{body}</div>;
  return (
    <label className="flex items-center gap-3 py-3 cursor-pointer">
      {body}
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={onToggle} />
      <span aria-hidden="true" className={cn(
        'w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-[#1F4AA0]',
        checked ? 'bg-[#1F4AA0] border-[#1F4AA0] text-white' : 'bg-white border-[#7C879E]',
      )}>
        {checked && <Check className="w-5 h-5" strokeWidth={3} />}
      </span>
    </label>
  );
}

/** Without a payment gateway parents still see what is due, and who to pay. */
function PayAtSchool() {
  const { activeChild } = useParentWorkspace();
  const { t } = useParentLang();
  const phone = tenDigits(useContacts(activeChild?._id).data?.school.phone);
  return (
    <section className={cn(CARD, 'p-4')}>
      <p className="text-base font-semibold m-0">{t('फ़ीस स्कूल कार्यालय में जमा करें', 'Pay at the school office')}</p>
      <p className="text-[15px] text-[#55607A] mt-1 mb-0">
        {t('इस स्कूल में अभी ऐप से भुगतान चालू नहीं है।', 'Paying in the app is not switched on for this school yet.')}
      </p>
      {phone && (
        <a href={telLink(phone)} className="mt-3 w-full min-h-[52px] rounded-full bg-[#1B2A4E] text-white text-base font-semibold flex items-center justify-center gap-2">
          <Phone className="w-5 h-5" aria-hidden="true" />{t('स्कूल को फ़ोन करें', 'Call the school')} {prettyPhone(phone)}
        </a>
      )}
    </section>
  );
}

export function FeesPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: workspace, children, isLoading: loadingFamily } = useParentWorkspace();
  const { t } = useParentLang();
  const { data, isLoading, isError, refetch } = useFees();

  // Everything due now starts ticked; only what the parent changes is kept here.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [typed, setTyped] = useState('');

  const unpaid = useMemo(() => data?.unpaid ?? [], [data]);
  const isChecked = (f: UnpaidFee) => changed[f._id] ?? f.dueNow;
  const picked = unpaid.filter(isChecked);
  const pickedTotal = Math.round(picked.reduce((s, f) => s + f.balance, 0) * 100) / 100;
  const own = typed ? Number(typed) : null;
  const allTotal = Math.round(unpaid.reduce((s, f) => s + f.balance, 0) * 100) / 100;
  const amount = own ?? pickedTotal;
  const tooMuch = own !== null && own > allTotal;

  const pay = useMutation({
    mutationFn: async (): Promise<PaymentResult | null> => {
      // A typed amount goes to the oldest dues first; ticked months are paid in full.
      const order = await parentWorkspaceApi.createPaymentOrder(
        own !== null ? { feeIds: unpaid.map((f) => f._id), amount: own } : { feeIds: picked.map((f) => f._id) },
      );
      const reply = await openRazorpay(order, workspace?.school.name ?? '');
      return reply ? parentWorkspaceApi.verifyPayment(reply) : null;
    },
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: feesKey });
      void qc.invalidateQueries({ queryKey: ['parent-workspace'] });
      if (result) navigate('/parent/fees/done', { replace: true, state: result });
    },
    onError: () => {
      // The money may have left the account even though the reply got lost.
      void qc.invalidateQueries({ queryKey: feesKey });
      toast.error(t('भुगतान पक्का नहीं हो पाया।', 'The payment could not be confirmed.'), {
        description: t('अगर पैसे कट गए हैं तो दोबारा न भरें। थोड़ी देर में यहाँ अपने आप दिखेगा।', 'If money was taken, do not pay again. It will show here by itself in a little while.'),
        duration: 10_000,
      });
    },
  });

  const online = data?.onlinePayment ?? false;
  const toggle = (f: UnpaidFee) => { setTyped(''); setChanged((c) => ({ ...c, [f._id]: !isChecked(f) })); };
  const dueNow = unpaid.filter((f) => f.dueNow);
  const later = unpaid.filter((f) => !f.dueNow);
  const rows = (fees: UnpaidFee[]) => fees.map((f) => (
    <li key={f._id}><FeeRow fee={f} checked={own === null && isChecked(f)} onToggle={online ? () => toggle(f) : undefined} /></li>
  ));

  return (
    <>
      <ScreenHeader title={t('फ़ीस भरें', 'Pay fees')} />
      <Page>
        {(isLoading || loadingFamily) && <Loading rows={3} />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {workspace && children.length === 0 && <NoChildren />}
        {data && children.length > 0 && (
          <>
            {online && dueNow.length > 0 && (
              <p className="text-[15px] text-[#55607A] m-0">{t('कम भरना हो तो महीने का निशान हटाएँ।', 'To pay less, untick a month.')}</p>
            )}
            <section className={cn(CARD, 'px-4 py-1')}>
              {dueNow.length === 0
                ? <p className="text-base font-semibold text-[#16713F] py-3 m-0">{t('अभी कोई फ़ीस बकाया नहीं है।', 'No fees are due right now.')}</p>
                : <ul className="m-0 p-0 list-none divide-y divide-[#DCE6F4]">{rows(dueNow)}</ul>}
              {online && unpaid.length > 0 && (
                <label className="flex items-center justify-between gap-3 py-3 border-t border-[#DCE6F4]">
                  <span className="text-base font-semibold">{t('या रकम लिखें', 'Or type an amount')}</span>
                  <span className={cn('flex items-center gap-1 h-12 px-3 rounded-xl border bg-white text-base', tooMuch ? 'border-[#B3261E]' : 'border-[#B9C8E0] focus-within:border-[#1F4AA0]')}>
                    ₹
                    <input
                      inputMode="numeric"
                      value={typed}
                      onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 7))}
                      placeholder="2000"
                      aria-invalid={tooMuch}
                      className="w-20 bg-transparent outline-none tabular-nums placeholder:text-[#7C879E]"
                    />
                  </span>
                </label>
              )}
            </section>
            {tooMuch && <p role="alert" className="text-[15px] font-medium text-[#B3261E] m-0">{t(`कुल बाकी ${rupees(allTotal)} है। इससे ज़्यादा नहीं भर सकते।`, `Only ${rupees(allTotal)} is left to pay.`)}</p>}

            {later.length > 0 && (
              <section className={cn(CARD, 'px-4 pt-3 pb-1')}>
                <h2 className="text-base font-semibold m-0">{t('आगे की फ़ीस', 'Coming up')}</h2>
                <ul className="m-0 p-0 list-none divide-y divide-[#DCE6F4]">{rows(later)}</ul>
              </section>
            )}

            <button type="button" onClick={() => navigate('/parent/receipts')} className={cn(CARD, 'w-full min-h-[56px] px-4 flex items-center gap-3 text-left')}>
              <FileText className="w-5 h-5 text-[#1F4AA0]" aria-hidden="true" />
              <span className="flex-1 text-base font-semibold">{t('पिछले भुगतान', 'Past payments')}</span>
              <ChevronRight className="w-5 h-5 text-[#55607A]" aria-hidden="true" />
            </button>

            {!online && unpaid.length > 0 && <PayAtSchool />}
            {online && unpaid.length > 0 && (
              <div className="pt-4">
                <div className="flex items-end justify-between">
                  <span className="text-base text-[#55607A]">{t('आप भर रहे हैं', 'You are paying')}</span>
                  <span className="text-[26px] leading-none font-semibold tabular-nums">{rupees(amount)}</span>
                </div>
                <Button tone="orange" className="mt-3" disabled={amount < 1 || tooMuch || pay.isPending} onClick={() => pay.mutate()}>
                  {pay.isPending && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
                  {pay.isPending ? t('रुकिए…', 'Please wait…') : t(`${rupees(amount)} भरें`, `Pay ${rupees(amount)}`)}
                </Button>
              </div>
            )}
          </>
        )}
      </Page>
    </>
  );
}

export default FeesPage;
