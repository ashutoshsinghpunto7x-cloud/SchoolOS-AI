import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown, ChevronRight, Database, FileText, Image as ImageIcon, IndianRupee, Info, Laptop, Layers, List, Loader2, Printer, Store, Users, X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { AccountantHomeData, AccountantMoneyRow } from '@schoolos/types';
import { cn } from '@/lib/utils';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { useAccountantHome, usePrintReceipts, useSendFeeReminders } from '@/features/accountant-workspace/hooks/useAccountantHome';
import { ConfirmButton } from '@/features/accountant-workspace/components/home/ConfirmButton';
import { PayVendorPanel } from '@/features/accountant-workspace/components/home/PayVendorPanel';
import { clock, dayLabel, inr, plural } from '@/features/accountant-workspace/components/home/ui';
import { receiptsCenterApi } from '@/features/accountant-workspace/api/receipts-center.api';
import { printPdf } from '@/features/accountant-workspace/lib/print-pdf';
import { CardTitle, PhoneError, PhoneSwitch, WhatsAppIcon, phoneDate, phoneGreeting } from './ui';

const LOW = 70;
const ROWS = 3;

/** The accountant's phone home, as in the design picture. AccountantDashboard adds the rest below it. */
export function AccountantPhoneHome() {
  const navigate = useNavigate();
  const { data: home, isLoading, error, refetch } = useAccountantHome();
  const [paying, setPaying] = useState(false);

  const actions = [
    { label: 'Collect fee', icon: IndianRupee, go: () => navigate('/accountant/collect-fee') },
    { label: 'Pay a vendor', icon: Store, go: () => setPaying(true) },
    { label: 'Receipts', icon: FileText, go: () => navigate('/accountant/receipts') },
    { label: 'Fee plans', icon: List, go: () => navigate('/accountant/fee-structure') },
  ];

  return (
    <div className="ph px-2 pt-0.5 space-y-[9px]">
      <Hero home={home} />
      {!home && !isLoading && error && <PhoneError message={`Could not load your accounts page. ${error.message}`} onRetry={() => void refetch()} />}
      {home ? <FeesByClass home={home} /> : isLoading && <div className="ph-card h-[168px] animate-pulse" />}

      <div className="ph-card h-[60px] p-[7px] grid grid-cols-4">
        {actions.map((a, i) => (
          <button key={a.label} type="button" onClick={a.go}
            className={cn('rounded-[10px] flex flex-col items-center justify-center gap-[3px] text-[11.5px] leading-[14px] font-medium active:bg-[#bedefd]',
              i === 0 && 'bg-gradient-to-b from-[#c6e2fe] to-[#b8dafd] shadow-[0_1px_4px_rgba(80,140,215,.3)]')}>
            <a.icon className="w-[17px] h-[17px]" strokeWidth={2} />{a.label}
          </button>
        ))}
      </div>

      {home ? <><Defaulters home={home} /><MoneyToday home={home} /></>
        : isLoading && <><div className="ph-card h-[131px] animate-pulse" /><div className="ph-card h-[126px] animate-pulse" /></>}

      {paying && <VendorSheet today={home?.today} onClose={() => setPaying(false)} />}
    </div>
  );
}

function Hero({ home }: { home?: AccountantHomeData }) {
  const hello = phoneGreeting();
  return (
    <section className="ph-hero px-[14px] pt-[10px] pb-[9px] !mb-[-3px]">
      <div className="flex items-center gap-[13px]">
        <span aria-hidden="true" className="ph-round w-[39px] h-[39px] flex items-center justify-center"><ImageIcon className="w-[19px] h-[19px]" strokeWidth={1.9} /></span>
        <div>
          <h1 className="text-[21px] leading-[25px] font-bold">{hello[0] + hello.slice(1).toLowerCase()}</h1>
          <p className="text-[12px] leading-[15px]">{phoneDate()}</p>
        </div>
      </div>
      <div className="mt-[16px] grid grid-cols-2 gap-[10px]">
        <HeroTile className="ph-tile" icon="text-[#1d6b45]" label={home ? `Collected, ${home.fees.percent}%` : 'Collected'} labelClass="text-[#1d6b45]" value={home && inr(home.fees.collected)} />
        <HeroTile className="ph-navy" icon="" label={home ? `Pending, ${plural(home.fees.pendingStudents, 'student', 'students')}` : 'Pending'} labelClass="" value={home && inr(home.fees.pending)} />
      </div>
    </section>
  );
}
const HeroTile = ({ className, icon, label, labelClass, value }: { className: string; icon: string; label: string; labelClass: string; value?: string }) => (
  <div className={cn('h-[50px] rounded-[11px] pl-[13px] pr-1.5 flex items-center gap-[12px] min-w-0 max-[379px]:pl-[9px] max-[379px]:gap-[8px]', className)}>
    <Layers className={cn('w-[22px] h-[22px] shrink-0', icon)} strokeWidth={1.8} />
    <div className="min-w-0">
      <p className={cn('text-[11px] leading-[14px] whitespace-nowrap', labelClass)}>{label}</p>
      <p className="text-[18px] leading-[21px] font-bold tabular-nums whitespace-nowrap">{value ?? '…'}</p>
    </div>
  </div>
);

function FeesByClass({ home }: { home: AccountantHomeData }) {
  const { fees, today, monthEnd } = home;
  const [chosen, setChosen] = useState<string | null>(null);
  const { mutate: remind, isPending } = useSendFeeReminders();
  const month = new Date(`${today}T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' });
  const most = fees.classes.reduce<(typeof fees.classes)[number] | null>((best, c) => (c.pendingAmount > (best?.pendingAmount ?? 0) ? c : best), null);
  const shown = fees.classes.find((c) => c.key === chosen) ?? most;
  const unpaid = shown?.unpaidStudentIds.length ?? 0;

  return (
    <section className="ph-card px-[7px] pt-[9px] pb-[7px]">
      <div className="px-[7px] flex items-center justify-between gap-2">
        <CardTitle className="whitespace-nowrap">{month} Fees by class</CardTitle>
        <div className="flex items-center gap-[8px] max-[379px]:gap-[5px] text-[10px] whitespace-nowrap">
          <span className="flex items-center gap-1"><i className="w-[9px] h-[9px] rounded-[2.5px] bg-[#6a5ae0]" />Students paid</span>
          <span className="flex items-center gap-1"><i className="w-[9px] h-[9px] rounded-[2.5px] bg-[#ff9f2e]" />Under {LOW}%<span className="max-[379px]:hidden -ml-0.5">paid</span></span>
        </div>
      </div>

      {fees.classes.length === 0 ? <p className="py-8 text-center text-[13px]">No fees are due in {month}. Add them from Fee plans.</p> : (
        <>
          {/* Five to a screen; more classes slide in from the right. */}
          <div className="ph-scroll -mx-[7px] px-[14px] py-[8px] flex gap-[6px]">
            {fees.classes.map((c) => {
              const percent = c.total ? (c.paid / c.total) * 100 : 0;
              const on = chosen === c.key;
              return (
                <button key={c.key} type="button" onClick={() => setChosen(c.key)} aria-pressed={on} aria-label={`Class ${c.label}: ${c.paid} of ${c.total} have paid`}
                  className={cn('ph-tile relative h-[70px] shrink-0 basis-[calc((100%-24px)/5)] min-w-[54px] pt-[8px] flex flex-col items-center overflow-hidden', on && 'ring-2 ring-[#1b4f93]')}>
                  <span className="text-[14.5px] leading-[18px] font-bold whitespace-nowrap">{c.label}</span>
                  <span className={cn('absolute inset-x-px bottom-px h-[25px] rounded-[9px] flex items-center justify-center',
                    c.paid > 0 && (percent < LOW ? 'ph-orange border border-white' : 'bg-[#6a5ae0] border border-white'))}>
                    <span className="min-w-[28px] h-[16px] px-1.5 rounded-full bg-[#1b2436] text-white text-[10.5px] font-medium tabular-nums flex items-center justify-center">{c.paid}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="ph-round min-h-[41px] pl-[10px] pr-[2px] py-[2px] flex items-center gap-[9px]">
            <Info className="w-[17px] h-[17px] shrink-0" strokeWidth={1.9} />
            <p className="flex-1 min-w-0 text-[11px] leading-[14px]">
              {!shown ? `Every class has paid for ${month}.` : unpaid === 0 ? <><b>Class {shown.label}:</b> everyone has paid.</> : (
                <>{shown.key === most?.key && 'Most pending. '}<b>Class {shown.label}:</b> {shown.paid} of {shown.total} have paid. {inr(shown.pendingAmount)} is pending.</>
              )}
            </p>
            {shown && unpaid > 0 && (
              <RemindButton key={shown.key} count={unpaid} busy={isPending} onSend={() => remind({ studentIds: shown.unpaidStudentIds, dueBefore: monthEnd })} />
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Messages real parents, so the first tap only asks. */
function RemindButton({ count, busy, onSend }: { count: number; busy: boolean; onSend: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <button type="button" disabled={busy} onBlur={() => setArmed(false)} onClick={() => { if (armed) onSend(); setArmed(!armed); }}
      className={cn('relative w-[120px] h-[33px] shrink-0 rounded-[12px] pl-[10px] pr-[6px] flex items-center gap-[7px] text-left text-[11px] leading-[12.5px] font-medium disabled:opacity-60 after:absolute after:-inset-y-1.5 after:inset-x-0',
        armed ? 'ph-navy' : 'ph-green')}>
      {busy ? <Loader2 className="w-[16px] h-[16px] shrink-0 animate-spin" /> : <WhatsAppIcon className="w-[16px] h-[16px] shrink-0" />}
      <span className="flex-1" aria-live="polite">{armed ? 'Tap again to send' : `Remind ${plural(count, 'parent', 'parents')}`}</span>
      <ChevronRight className="w-[14px] h-[14px] shrink-0" />
    </button>
  );
}

function Defaulters({ home }: { home: AccountantHomeData }) {
  const navigate = useNavigate();
  const { data: settings } = useSchoolSettings();
  const { families, rows } = home.defaulters;
  const [tab, setTab] = useState<'list' | 'message'>('list');
  const [all, setAll] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const { mutate: remind, isPending } = useSendFeeReminders();
  const reachable = useMemo(() => rows.filter((r) => r.hasPhone), [rows]);
  // Someone who paid since being ticked drops out of the list, and so out of the message.
  const chosen = reachable.filter((r) => ticked.has(r.studentId));
  const sample = chosen[0] ?? reachable[0];
  const toggle = (id: string) => setTicked((cur) => { const next = new Set(cur); if (!next.delete(id)) next.add(id); return next; });

  return (
    <section className="ph-card px-[10px] pt-[8px] pb-[6px]">
      <div className="flex items-center gap-[10px]">
        <Users className="w-[25px] h-[25px] shrink-0" strokeWidth={1.8} />
        <div className="flex-1 min-w-0">
          <CardTitle className="leading-[16px]">Defaulters</CardTitle>
          <p className="truncate text-[11px] leading-[14px]">{plural(families, 'family', 'families')}, 2 months or more</p>
        </div>
        <PhoneSwitch label="Defaulters view" value={tab} onChange={setTab} options={[{ value: 'list', label: 'List' }, { value: 'message', label: 'Message' }]} />
      </div>

      {rows.length === 0 ? <p className="py-6 text-center text-[13px]">No family owes two months or more.</p> : tab === 'list' ? (
        <>
          <ul className="mt-[5px] p-0 list-none divide-y divide-[#c3d8f3]">
            {(all ? rows : rows.slice(0, ROWS)).map((r) => (
              <li key={r.studentId} className="h-[27px] flex items-center text-[11.5px]">
                <label className="h-full pl-[5px] pr-[12px] flex items-center gap-[10px] cursor-pointer">
                  <input type="checkbox" checked={ticked.has(r.studentId) && r.hasPhone} disabled={!r.hasPhone} onChange={() => toggle(r.studentId)}
                    aria-label={`Choose ${r.studentName}`} style={{ accentColor: '#1b2f5c' }} className="w-[14px] h-[14px] disabled:opacity-40" />
                  <span className="min-w-[33px] h-[17px] px-1.5 rounded-full bg-white text-[11px] font-bold flex items-center justify-center">{r.classLabel}</span>
                </label>
                <button type="button" title="Collect this student's fee" onClick={() => navigate(`/accountant/collect-fee?studentId=${r.studentId}`)}
                  className="h-full flex-1 min-w-0 flex items-center text-left">
                  <span className="flex-1 min-w-0 truncate font-medium">{r.studentName}</span>
                  <span className="w-[62px] text-[11px] text-[#56658a]">{r.hasPhone ? `${r.months} months` : 'No phone'}</span>
                  <span className="w-[62px] pr-[6px] text-right text-[13px] font-bold tabular-nums">{inr(r.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
          {rows.length > ROWS && (
            <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="ph-line w-full h-[26px] border-t text-[11.5px] font-semibold text-[#1b4f93]">
              {all ? 'Show fewer' : `Show all ${rows.length} students`}
            </button>
          )}
        </>
      ) : (
        <div className="py-2 text-[12.5px] leading-[18px]">
          <p>Each parent gets this with their own child&apos;s name and amount.</p>
          {/* Same words as the school's WhatsApp fee reminder (fnic_fee_reminder on the server). */}
          <div className="mt-2 rounded-[14px] rounded-tl-[4px] bg-white px-3 py-2.5">
            Dear Parent, this is a reminder that school fees of <b>{sample ? inr(sample.amount) : 'the amount'}</b> for <b>{sample?.studentName ?? 'your child'}</b> are pending. The due date is <b>{sample ? dayLabel(sample.oldestDue) : 'the due date'}</b>. Please pay at the school office. If you have already paid, please ignore this message.
            {settings?.schoolName && <span className="block mt-1.5">– {settings.schoolName}</span>}
          </div>
        </div>
      )}

      {rows.length > 0 && (tab === 'message' || chosen.length > 0) && (
        <div className="py-1.5 flex items-center justify-between gap-2">
          {chosen.length > 0
            ? <span className="text-[12.5px] font-bold">{plural(chosen.length, 'student', 'students')}, {inr(chosen.reduce((s, r) => s + r.amount, 0))}</span>
            : <button type="button" disabled={!reachable.length} onClick={() => setTicked(new Set(reachable.map((r) => r.studentId)))} className="ph-tile h-10 px-4 text-[12.5px] font-semibold disabled:opacity-50">Select all</button>}
          <ConfirmButton label="Send on WhatsApp" confirmLabel={`Tap again to send ${chosen.length}`} resetKey={chosen.map((r) => r.studentId).join()}
            disabled={!chosen.length} busy={isPending} className="!h-10 !px-4 !text-[12.5px]"
            onConfirm={() => remind({ studentIds: chosen.map((r) => r.studentId), dueBefore: home.today }, { onSuccess: () => setTicked(new Set()) })} />
        </div>
      )}
    </section>
  );
}

function MoneyToday({ home }: { home: AccountantHomeData }) {
  const { money } = home;
  const receipts = usePrintReceipts();
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = tab === 'in' ? money.cameIn : money.wentOut;

  const print = async (r: AccountantMoneyRow) => {
    if (r.paymentIds) { await receipts.print(r.id, r.paymentIds); return; }
    setBusy(r.id);
    try { await printPdf(await receiptsCenterApi.entryReceiptBlob(r.id)); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'Could not print the receipt'); }
    finally { setBusy(null); }
  };

  const tile = (icon: ReactNode, label: string, amount: number, red = false) => (
    <div className={cn('ph-tile h-[69px] flex flex-col items-center justify-center', red && '[&>*:not(b)]:text-[#97211c]')}>
      {icon}
      <span className="mt-[3px] text-[11px] leading-[14px]">{label}</span>
      <b className="text-[14px] leading-[18px] tabular-nums">{inr(amount)}</b>
    </div>
  );
  const I = 'w-[19px] h-[19px]';

  return (
    <section className="ph-card ph-mint px-[10px] pt-[8px] pb-[13px]">
      <div className="flex items-center gap-[10px] pl-[4px]">
        <Database className="w-[22px] h-[22px]" strokeWidth={1.8} />
        <CardTitle className="flex-1">Money today</CardTitle>
        {/* Tapping a side opens its entries; tapping the open side closes them. */}
        <PhoneSwitch label="Money today entries" value={tab} onChange={(v) => { setOpen(!(open && v === tab)); setTab(v); }}
          options={[{ value: 'in', label: 'Came in' }, { value: 'out', label: 'Went out' }]} />
      </div>
      <div className="mt-[9px] grid grid-cols-4 gap-[6px]">
        {tile(<Laptop className={I} strokeWidth={1.8} />, 'Online', money.online)}
        {tile(<Users className={I} strokeWidth={1.8} />, 'At counter', money.counter)}
        {tile(<ArrowDown className={I} strokeWidth={2} />, 'Paid out', money.paidOut, true)}
        {tile(<SafeIcon className={I} />, 'Cash box', money.cashBox)}
      </div>
      {open && (rows.length === 0 ? <p className="pt-3 text-center text-[13px]">{tab === 'in' ? 'No money received yet today.' : 'No money paid out yet today.'}</p> : (
        <ul className="mt-2 p-0 list-none divide-y divide-[#c3d8f3]">
          {rows.map((r) => {
            // Expenses, vendor payments and salaries have no receipt of their own to print.
            const printable = !!r.paymentIds || r.kind === 'other' || r.kind === 'voucher';
            const printing = busy === r.id || receipts.printing === r.id;
            return (
              <li key={r.id} className="min-h-[46px] flex items-center gap-2">
                <span className="flex-1 min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{r.title}</span>
                  <span className="block truncate text-[11.5px] text-[#40567c]">{r.detail}, {clock(r.at)}, {r.modeLabel.replace(' Transfer', '')}</span>
                </span>
                <b className="text-[13.5px] tabular-nums">{inr(r.amount)}</b>
                {printable && (
                  <button type="button" onClick={() => void print(r)} disabled={printing} aria-label={`Print receipt for ${r.title}`} className="w-10 h-10 -mr-1 flex items-center justify-center text-[#13713F]">
                    {printing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ))}
    </section>
  );
}

function VendorSheet({ today, onClose }: { today?: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-[#0f1f45]/40 !m-0" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Pay a vendor" onClick={(e) => e.stopPropagation()}
        className="ph-sheet ph-bg w-full h-[min(520px,86dvh)] rounded-t-[24px] p-4 flex flex-col gap-3" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold">Pay a vendor</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ph-round w-10 h-10 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
        <PayVendorPanel today={today ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })} />
      </div>
    </div>
  );
}

const SafeIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="12" cy="12" r="2.8" /><path d="M7 7h.01M17 7h.01M7 17h.01M17 17h.01" strokeWidth="2.2" />
  </svg>
);
