import { useState, useId, useRef, useEffect, useCallback } from 'react';

const AUTO_PRINT_KEY = 'schoolos.receipt.autoPrint';
import {
  Printer, Download, Mail, Loader2, CheckCircle2,
  ShieldCheck, User, GraduationCap, FolderKanban, CreditCard, MapPin,
  MessageCircle, AlertTriangle, RefreshCw, Circle,
} from 'lucide-react';
import { useUpdateStudent } from '@/features/students/hooks/useStudents';
import { useSendReceiptEmail } from '../hooks/useAccountantWorkspace';
import { accountantHomeApi } from '../api/accountant-home.api';
import { useWhatsappReceiptStatus, useRetryWhatsappReceipt } from '@/features/fees/hooks/useFees';
import { feesApi } from '@/features/fees/api/fees.api';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import fnicLogo from '@/assets/illustrations/fnic-logo.jpg';
import { localDateString } from '@/lib/date';

const fmt = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n);

// FNIC's legacy identity — only used when School Settings still has the default
// name ("FNIC"). Every other school's receipts use its own name/logo/address.
export const SCHOOL_NAME = 'Florence Nightingale Inter College';
export const SCHOOL_ADDRESS = 'Tulsi Puram, Triveni Nagar - 2, Triveni Nagar, Lucknow, Uttar Pradesh 226020';

/** The school identity printed on receipts, resolved from School Settings (mirrors the server's PDF branding). */
export function useReceiptBrand(): { name: string; address?: string; logo?: string; legacyStamp: boolean } {
  const { data: settings } = useSchoolSettings();
  const rawName = (settings?.schoolName ?? '').trim();
  const isFnic = !rawName || rawName.toUpperCase() === 'FNIC' || /florence nightingale/i.test(rawName);
  return {
    name: isFnic ? SCHOOL_NAME : rawName,
    address: settings?.reportCardBranding?.address?.trim() || (isFnic ? SCHOOL_ADDRESS : undefined),
    logo: settings?.logoUrl || (isFnic ? fnicLogo : undefined),
    legacyStamp: isFnic,
  };
}

function BrandLogo({ className, brandName, logo }: { className: string; brandName: string; logo?: string }) {
  if (logo) return <img src={logo} alt={brandName} className={className} />;
  return (
    <div className={`${className} bg-[#1B2A4E] text-white flex items-center justify-center font-bold`}>
      {brandName.charAt(0).toUpperCase()}
    </div>
  );
}

export interface CollectContext {
  studentId?: string;
  studentName: string;
  class: string;
  section: string;
  fatherName?: string;
  parentPhone?: string;
  email?: string;
}

export interface ReceiptLineItem { label: string; amount: number; }

// ── Receipt ────────────────────────────────────────────────────────────────────

function ReceiptRow({
  icon: Icon, label, value,
}: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-dotted border-gray-200 last:border-b-0">
      <span className="flex items-center gap-2 text-sm text-gray-500">
        <Icon className="w-4 h-4 text-gray-400" />
        {label}
      </span>
      <span className="font-semibold text-gray-900 text-right">{value}</span>
    </div>
  );
}

// On-screen preview — a wide, invoice-style landscape card (school brand + receipt
// meta on top, student info / fee breakdown side-by-side, signatures on the bottom).
export function ReceiptCopy({
  context, lineItems, total, paymentMode, receiptNumber, copyLabel,
}: {
  context: CollectContext; lineItems: ReceiptLineItem[]; total: number;
  paymentMode: string; receiptNumber?: string; copyLabel: string;
}) {
  const dateLabel = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const brand = useReceiptBrand();

  return (
    <div data-no-translate className="receipt-copy relative bg-white rounded-[24px] border border-gray-200 shadow-sm p-6 text-left w-full">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-full px-3 py-1 mb-3">
        <ShieldCheck className="w-3.5 h-3.5" />
        {copyLabel.toUpperCase()}
      </span>

      {/* Centered brand header — logo, school name, full address, "Fee Receipt" banner */}
      <div className="flex flex-col items-center text-center pb-3 border-b border-gray-200">
        <BrandLogo logo={brand.logo} brandName={brand.name} className="w-14 h-14 rounded-full object-cover shrink-0 mb-2" />
        <p className="font-serif text-2xl font-bold text-gray-900 leading-tight">{brand.name}</p>
        {brand.address && (
          <p className="text-sm text-gray-400 mt-1 flex items-center justify-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-gray-300 shrink-0" />{brand.address}
          </p>
        )}
        <p className="text-lg font-bold text-emerald-600 mt-2">Fee Receipt</p>
      </div>

      <div className="flex items-center justify-between pt-4">
        <div>
          <p className="text-[11px] font-semibold text-gray-400 tracking-wide">RECEIPT NO.</p>
          <p className="text-base font-bold text-gray-900 mt-0.5">{receiptNumber || '—'}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold text-gray-400 tracking-wide">DATE</p>
          <p className="text-base font-bold text-gray-900 mt-0.5">{dateLabel}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-8 py-4">
        <div>
          <ReceiptRow icon={User} label="Student Name" value={context.studentName} />
          <ReceiptRow icon={User} label="Father's Name" value={context.fatherName || '—'} />
          <ReceiptRow icon={GraduationCap} label="Class" value={context.class} />
          <ReceiptRow icon={FolderKanban} label="Section" value={context.section} />
          <ReceiptRow icon={CreditCard} label="Payment Mode" value={<span className="capitalize">{paymentMode}</span>} />
        </div>

        <div>
          <p className="text-[11px] font-bold text-gray-400 tracking-wide mb-2">FEE DETAILS</p>
          <div className="rounded-2xl border border-gray-200 overflow-hidden">
            <div className="grid grid-cols-2 bg-gray-50 px-5 py-2.5 border-b border-dashed border-gray-200">
              <span className="text-[11px] font-bold text-gray-400 tracking-wide">DESCRIPTION</span>
              <span className="text-[11px] font-bold text-gray-400 tracking-wide text-right">AMOUNT (₹)</span>
            </div>
            {lineItems.map((li, i) => (
              <div key={i} className="grid grid-cols-2 px-5 py-3 text-sm text-gray-700">
                <span>{li.label}</span>
                <span className="text-right font-medium text-gray-800">{fmt(li.amount)}</span>
              </div>
            ))}
            <div className="grid grid-cols-2 px-5 py-3.5 bg-emerald-50/70 border-t-2 border-emerald-500">
              <span className="text-sm font-bold text-emerald-700 tracking-wide">TOTAL AMOUNT PAID</span>
              <span className="text-right text-lg font-bold text-emerald-700">{fmt(total)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between pt-4 border-t border-dashed border-gray-200">
        <div className="w-44">
          <div className="border-t-2 border-gray-800 mb-2" />
          <p className="text-[11px] text-gray-400">Student/Guardian Signature</p>
        </div>
        <StampSeal className="w-14 h-14 shrink-0" name={brand.name} legacy={brand.legacyStamp} />
        <div className="w-44 text-right">
          <div className="border-t-2 border-gray-800 mb-2" />
          <p className="text-[11px] text-gray-400">Accountant Stamp/Signature</p>
        </div>
      </div>
    </div>
  );
}

// Compact label/value pair used inside the landscape print layout.
function PrintReceiptRow({
  icon: Icon, label, value, last,
}: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode; last?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-[1.8mm] ${last ? '' : 'border-b border-dotted border-gray-200'}`}>
      <span className="flex items-center gap-[2mm] text-[7.5px] text-gray-500">
        <Icon className="w-[3mm] h-[3mm] text-gray-400" />
        {label}
      </span>
      <span className="text-[8.5px] font-semibold text-gray-900 text-right">{value}</span>
    </div>
  );
}

// Print copy — the exact same visual design as the on-screen ReceiptCopy above,
// scaled down in real mm units so it fits cleanly within half of an A4 landscape
// sheet (see the @page rule in FeeReceiptSuccessScreen below) with nothing clipped.
export function PrintReceiptCopy({
  context, lineItems, total, paymentMode, receiptNumber, copyLabel,
}: {
  context: CollectContext; lineItems: ReceiptLineItem[]; total: number;
  paymentMode: string; receiptNumber?: string; copyLabel: string;
}) {
  const dateLabel = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const brand = useReceiptBrand();

  return (
    <div data-no-translate className="print-receipt-copy relative bg-white rounded-[3mm] border border-gray-200 p-[6mm] text-left w-full h-full flex flex-col">
      <span className="inline-flex items-center gap-[1mm] text-[7px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-full px-[3mm] py-[1mm] mb-[2mm] self-start">
        <ShieldCheck className="w-[3mm] h-[3mm]" />
        {copyLabel.toUpperCase()}
      </span>

      {/* Centered brand header — logo, school name, full address, "Fee Receipt" banner */}
      <div className="flex flex-col items-center text-center pb-[2mm] border-b border-gray-200">
        <BrandLogo logo={brand.logo} brandName={brand.name} className="w-[16mm] h-[16mm] rounded-full object-cover shrink-0 mb-[1.5mm]" />
        <p className="font-serif text-[13px] font-bold text-gray-900 leading-tight">{brand.name}</p>
        {brand.address && (
          <p className="text-[7.5px] text-gray-400 mt-[0.5mm] flex items-center justify-center gap-[1mm]">
            <MapPin className="w-[2.5mm] h-[2.5mm] text-gray-300 shrink-0" />{brand.address}
          </p>
        )}
        <p className="text-[11px] font-bold text-emerald-600 mt-[1.5mm]">Fee Receipt</p>
      </div>

      <div className="flex items-center justify-between pt-[2mm]">
        <div>
          <p className="text-[7px] font-semibold text-gray-400 tracking-wide">RECEIPT NO.</p>
          <p className="text-[10px] font-bold text-gray-900">{receiptNumber || '—'}</p>
        </div>
        <div className="text-right">
          <p className="text-[7px] font-semibold text-gray-400 tracking-wide">DATE</p>
          <p className="text-[10px] font-bold text-gray-900">{dateLabel}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-[8mm] py-[3mm] flex-1">
        <div>
          <PrintReceiptRow icon={User} label="Student Name" value={context.studentName} />
          <PrintReceiptRow icon={User} label="Father's Name" value={context.fatherName || '—'} />
          <PrintReceiptRow icon={GraduationCap} label="Class" value={context.class} />
          <PrintReceiptRow icon={FolderKanban} label="Section" value={context.section} />
          <PrintReceiptRow icon={CreditCard} label="Payment Mode" value={<span className="capitalize">{paymentMode}</span>} last />
        </div>

        <div>
          <p className="text-[7px] font-bold text-gray-400 tracking-wide mb-[1.5mm]">FEE DETAILS</p>
          <div className="rounded-[2mm] border border-gray-200 overflow-hidden">
            <div className="grid grid-cols-2 bg-gray-50 px-[4mm] py-[1.5mm] border-b border-dashed border-gray-200">
              <span className="text-[7px] font-bold text-gray-400 tracking-wide">DESCRIPTION</span>
              <span className="text-[7px] font-bold text-gray-400 tracking-wide text-right">AMOUNT (₹)</span>
            </div>
            {lineItems.map((li, i) => (
              <div key={i} className="grid grid-cols-2 px-[4mm] py-[1.5mm] text-[8.5px] text-gray-700">
                <span>{li.label}</span>
                <span className="text-right font-medium text-gray-800">{fmt(li.amount)}</span>
              </div>
            ))}
            <div className="grid grid-cols-2 px-[4mm] py-[2mm] bg-emerald-50 border-t-2 border-emerald-500">
              <span className="text-[8px] font-bold text-emerald-700 tracking-wide">TOTAL AMOUNT PAID</span>
              <span className="text-right text-[12px] font-bold text-emerald-700">{fmt(total)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between pt-[3mm] mt-[1mm] border-t border-dashed border-gray-200">
        <div className="w-[40mm]">
          <div className="border-t-2 border-gray-800 mb-[1.5mm]" />
          <p className="text-[7px] text-gray-400">Student/Guardian Signature</p>
        </div>
        <StampSeal className="w-[16mm] h-[16mm] shrink-0" name={brand.name} legacy={brand.legacyStamp} />
        <div className="w-[40mm] text-right">
          <div className="border-t-2 border-gray-800 mb-[1.5mm]" />
          <p className="text-[7px] text-gray-400">Accountant Stamp/Signature</p>
        </div>
      </div>
    </div>
  );
}

function StampSeal({ className = '', name, legacy }: { className?: string; name: string; legacy: boolean }) {
  const uid = useId().replace(/[:]/g, '');
  return (
    <svg viewBox="0 0 100 100" className={className}>
      <defs>
        <path id={`stampPath-${uid}`} d="M 50,50 m -36,0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0" />
      </defs>
      <circle cx="50" cy="50" r="44" fill="none" stroke="#0F5132" strokeWidth="1.2" opacity="0.7" />
      <circle cx="50" cy="50" r="36" fill="none" stroke="#0F5132" strokeWidth="1" opacity="0.7" />
      <text fontSize="6.2" fill="#0F5132" letterSpacing="1.5" opacity="0.85">
        <textPath href={`#stampPath-${uid}`} startOffset="1%">
          ★ {name.toUpperCase()} ★{legacy ? ' TRIVENI NAGAR' : ''}
        </textPath>
      </text>
      <text x="50" y="47" textAnchor="middle" fontSize="8" fontWeight="700" fill="#0F5132" opacity="0.85">{legacy ? 'TRIVENI' : 'OFFICIAL'}</text>
      <text x="50" y="58" textAnchor="middle" fontSize="8" fontWeight="700" fill="#0F5132" opacity="0.85">{legacy ? 'NAGAR' : 'SEAL'}</text>
    </svg>
  );
}

/**
 * One payment's automatic WhatsApp receipt delivery status — polls until it
 * reaches a terminal state (see useWhatsappReceiptStatus), matching the
 * Collect Fee → ✓ Receipt Sent flow: the accountant never clicks "send",
 * they just see where it landed.
 */
const MISSING_PHONE_RE = /no (whatsapp|phone)/i;

function WhatsAppReceiptStatusRow({ paymentId, studentId }: { paymentId: string; studentId?: string }) {
  const { data: status, isLoading } = useWhatsappReceiptStatus(paymentId);
  const { mutateAsync: retryMutation, isPending: retrying } = useRetryWhatsappReceipt(paymentId);
  const [retryError, setRetryError] = useState<string | null>(null);
  const retry = async () => {
    setRetryError(null);
    try { await retryMutation(); } catch (e) { setRetryError(e instanceof Error ? e.message : 'Could not resend the WhatsApp receipt'); }
  };
  const addNumberLink = studentId
    ? <a href={`/students/${studentId}`} className="font-semibold underline shrink-0">Add Parent WhatsApp Number</a>
    : null;

  if (isLoading || !status) {
    return (
      <div className="flex items-center gap-2 text-xs text-gray-400">
        <Circle className="w-3.5 h-3.5 animate-pulse" /> Sending receipt to WhatsApp…
      </div>
    );
  }

  if (status.status === 'SENT' || status.status === 'DELIVERED' || status.status === 'READ') {
    return (
      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600">
        <MessageCircle className="w-3.5 h-3.5" />
        Receipt sent to parent via WhatsApp{status.status === 'READ' ? ' — read' : status.status === 'DELIVERED' ? ' — delivered' : ''}
      </div>
    );
  }

  if (status.status === 'SKIPPED') {
    // Only a missing number should send the accountant to the student record —
    // any other skip reason (working hours, channel off, test allowlist…) has
    // nothing to do with the phone number, so offer a re-send instead.
    const missingPhone = MISSING_PHONE_RE.test(`${status.errorMessage ?? ''} ${retryError ?? ''}`);
    return (
      <div className="flex items-center justify-between gap-2 text-xs text-amber-600 bg-amber-50 rounded-lg px-2.5 py-1.5">
        <span className="flex items-center gap-2"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Fee collected — {retryError || status.errorMessage || 'WhatsApp receipt not sent'}</span>
        {missingPhone ? addNumberLink : (
          <button onClick={() => retry()} disabled={retrying} className="flex items-center gap-1 font-semibold underline shrink-0 disabled:opacity-50">
            {retrying ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Send now
          </button>
        )}
      </div>
    );
  }

  if (status.status === 'FAILED') {
    // A retry that fails because the parent has no number can't be fixed by retrying
    // again — point the accountant at the student record instead.
    const missingPhone = MISSING_PHONE_RE.test(`${status.errorMessage ?? ''} ${retryError ?? ''}`);
    return (
      <div className="flex items-center justify-between gap-2 text-xs text-red-600 bg-red-50 rounded-lg px-2.5 py-1.5">
        <span className="flex items-center gap-2"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Fee collected successfully, but WhatsApp delivery failed{retryError ? ` — ${retryError}` : '.'}</span>
        {missingPhone && addNumberLink ? addNumberLink : <button
          onClick={() => retry()}
          disabled={retrying}
          className="flex items-center gap-1 font-semibold underline shrink-0 disabled:opacity-50"
        >
          {retrying ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Retry WhatsApp
        </button>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 text-xs text-gray-400">
      <Circle className="w-3.5 h-3.5 animate-pulse" /> Sending receipt to WhatsApp…
    </div>
  );
}

async function downloadReceiptPdf(paymentId: string, filenameHint?: string) {
  const blob = await feesApi.downloadReceiptPdf(paymentId);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenameHint || 'Receipt'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Post-payment screen: on-screen receipt preview, print (2 copies), download, and email. Shared by every fee-collection flow so every receipt in the app looks identical. */
export function FeeReceiptSuccessScreen({
  context, lineItems, total, paymentMode, receiptNumber, paymentIds, onDone,
}: {
  context: CollectContext; lineItems: ReceiptLineItem[]; total: number;
  paymentMode: string; receiptNumber?: string;
  /** Underlying FeePayment id(s) this receipt covers — one per fee item collected in this
   *  transaction (a multi-month collection produces several). Drives the automatic WhatsApp
   *  delivery status row(s) below and the real-PDF download button. */
  paymentIds?: string[];
  onDone: () => void;
}) {
  const { mutateAsync: sendEmail, isPending: sending, error, isSuccess } = useSendReceiptEmail();
  const { mutateAsync: updateStudent } = useUpdateStudent(context.studentId ?? '');
  const [email, setEmail] = useState(context.email ?? '');
  const paymentDate = localDateString();
  const [autoPrint, setAutoPrint] = useState(() => localStorage.getItem(AUTO_PRINT_KEY) === '1');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const autoPrinted = useRef(false);

  // Print = save a PDF copy first (automatic, no extra click), then open print.
  // With Chrome started in kiosk-printing mode (see scripts/setup-receipt-printing.ps1)
  // the print goes straight to the default printer with no dialog.
  const printAndSave = useCallback(async () => {
    if (paymentIds?.[0]) {
      setSaveState('saving');
      try {
        await downloadReceiptPdf(paymentIds[0], `Receipt-${receiptNumber || context.studentName}`);
        setSaveState('saved');
      } catch { setSaveState('idle'); }
    }
    window.print();
    // Printed here, so it need not wait in "Receipts to give" on the accountant's home page.
    if (paymentIds?.length) accountantHomeApi.markReceiptsGiven(paymentIds, true).catch(() => {});
  }, [paymentIds, receiptNumber, context.studentName]);

  useEffect(() => {
    if (autoPrint && !autoPrinted.current) {
      autoPrinted.current = true;
      void printAndSave();
    }
  }, [autoPrint, printAndSave]);

  async function handleSendEmail() {
    const toEmail = email.trim();
    if (!toEmail) return;
    await sendEmail({
      toEmail,
      studentName: context.studentName,
      class: context.class,
      section: context.section,
      feeDescription: lineItems.map((l) => l.label).join(', '),
      amount: total,
      paymentDate,
    });
    // Remember this email on the student record for future receipts, until changed again.
    if (context.studentId && toEmail !== context.email) {
      updateStudent({ email: toEmail }).catch(() => {});
    }
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-4">
      {/*
        Both copies print on a single standard A4 sheet — the parent/student
        copy on the top half, the school copy on the bottom half, separated
        by a dashed cut-line — rather than one copy per page. `@page` stays
        OUTSIDE `@media print` — nesting it inside the media block is
        unreliable across browsers.
      */}
      <style>{`
        @page { size: A4 portrait; margin: 8mm; }
        @media print {
          body * { visibility: hidden; }
          #receipt-print-area, #receipt-print-area * { visibility: visible; }
          #receipt-print-area {
            position: absolute; top: 0; left: 0; width: 100%; height: 100%;
            display: flex; flex-direction: column;
          }
          #receipt-print-area .print-page {
            width: 100%; height: calc(50% - 4mm);
            display: flex; align-items: stretch; justify-content: center;
          }
          #receipt-print-area .print-cut-line {
            width: 100%; height: 8mm; flex-shrink: 0;
            display: flex; align-items: center; justify-content: center;
            border-top: 1px dashed #9CA3AF;
          }
        }
      `}</style>

      {/* Everything fits one screen: receipt on the left, status + actions on the right. */}
      <div className="print:hidden grid lg:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
        <ReceiptCopy context={context} lineItems={lineItems} total={total} paymentMode={paymentMode} receiptNumber={receiptNumber} copyLabel="School Copy" />

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900 leading-tight">Payment Collected!</h2>
              {receiptNumber && <p className="text-xs text-gray-400">Receipt No: {receiptNumber} · {fmt(total)}</p>}
            </div>
          </div>

          {paymentIds && paymentIds.length > 0 && (
            <div className="space-y-1.5">
              {paymentIds.map((id) => (
                <WhatsAppReceiptStatusRow key={id} paymentId={id} studentId={context.studentId} />
              ))}
            </div>
          )}

          <button
            onClick={printAndSave}
            className="h-12 bg-emerald-700 text-white font-semibold rounded-xl text-sm hover:bg-emerald-800 transition-colors flex items-center justify-center gap-2"
          >
            <Printer className="w-4 h-4" /> Print &amp; Save Receipt (2 copies)
          </button>
          <p className="text-[11px] text-gray-400 -mt-1.5">
            {saveState === 'saved' ? 'PDF copy saved to Downloads. ' : saveState === 'saving' ? 'Saving PDF copy… ' : ''}
            Print saves a PDF copy automatically.
          </p>
          <label className="flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox" checked={autoPrint}
              onChange={(e) => { setAutoPrint(e.target.checked); localStorage.setItem(AUTO_PRINT_KEY, e.target.checked ? '1' : '0'); }}
              className="w-4 h-4 accent-emerald-700"
            />
            Print automatically after every payment
          </label>
          <button
            onClick={() => {
              if (!paymentIds?.[0]) { window.print(); return; }
              downloadReceiptPdf(paymentIds[0], `Receipt-${receiptNumber || context.studentName}`)
                .catch((e) => alert(e instanceof Error ? e.message : 'Could not download the receipt'));
            }}
            className="h-10 bg-white border border-gray-200 text-gray-700 font-semibold rounded-xl text-sm hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" /> Download Receipt only
          </button>

          {/* Email receipt */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <label className="text-xs font-semibold text-gray-500 mb-1.5 flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Email Receipt</label>
            <div className="flex gap-2">
              <input
                type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="parent@email.com"
                className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-gray-200"
              />
              <button
                onClick={handleSendEmail}
                disabled={!email.trim() || sending}
                className="h-9 px-3.5 bg-gray-800 hover:bg-gray-900 disabled:opacity-50 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Send'}
              </button>
            </div>
            {isSuccess ? (
              <p className="text-xs text-emerald-600 mt-1.5">Receipt sent — email saved on the student's record.</p>
            ) : context.email ? (
              <p className="text-xs text-gray-400 mt-1.5">Pre-filled from the student's saved email.</p>
            ) : null}
            {error && <p className="text-xs text-red-500 mt-1.5">{error instanceof Error ? error.message : 'Failed to send'}</p>}
          </div>

          <button
            onClick={onDone}
            className="h-10 bg-white border border-gray-200 text-gray-700 font-semibold rounded-xl text-sm hover:bg-gray-50 transition-colors"
          >
            Collect Another Payment
          </button>
        </div>
      </div>

      {/* Both copies, only rendered for print — stacked as the top and bottom halves of one A4 page, split by a dashed cut-line. */}
      <div id="receipt-print-area" className="hidden print:block">
        <div className="print-page">
          <PrintReceiptCopy context={context} lineItems={lineItems} total={total} paymentMode={paymentMode} receiptNumber={receiptNumber} copyLabel="Student / Parent Copy" />
        </div>
        <div className="print-cut-line" />
        <div className="print-page">
          <PrintReceiptCopy context={context} lineItems={lineItems} total={total} paymentMode={paymentMode} receiptNumber={receiptNumber} copyLabel="School Copy" />
        </div>
      </div>
    </div>
  );
}
