import type { IFeeRecord } from '../fees/fee.model';
import type { IFeePayment } from '../fees/fee.payment.model';
import type { IStudent } from '../students/student.model';
import type { IDeskEntry } from './desk-entry.model';
import { ReceiptDoc, fmtMoney, modeLabel } from './pdf-kit';

// Turns app records into the neutral ReceiptDoc the PDF kit draws, so a fee
// receipt, an "other payment" receipt and a payment voucher all share one
// layout and differ only in their wording.

export function feeDescription(record: Pick<IFeeRecord, 'customHead' | 'description' | 'feeHead' | 'month'> | undefined): string {
  if (!record) return 'Fee payment';
  const base = record.customHead || record.description || `${record.feeHead.charAt(0).toUpperCase()}${record.feeHead.slice(1)} Fee`;
  return record.month && !base.toLowerCase().includes(record.month.toLowerCase()) ? `${base} (${record.month})` : base;
}

export function feeReceiptDoc(
  record: IFeeRecord | undefined,
  payment: IFeePayment,
  student: Pick<IStudent, 'fullName' | 'admissionNumber' | 'fatherName' | 'motherName'> | undefined,
  copyLabel: string,
): ReceiptDoc {
  const strip: [string, string][] = [['Payment Mode', modeLabel(payment.paymentMode)]];
  if (record?.academicYear) strip.push(['Academic Year', record.academicYear]);
  if (payment.referenceNumber) strip.push(['Reference No.', payment.referenceNumber]);

  return {
    title: 'FEE RECEIPT',
    copyLabel,
    numberLabel: 'Receipt No.',
    number: payment.receiptNumber || '—',
    date: payment.paymentDate,
    strip,
    parties: [
      ['Student Name', student?.fullName ?? record?.studentName ?? '—'],
      ['Admission No.', student?.admissionNumber ?? '—'],
      ["Father's Name", student?.fatherName || student?.motherName || '—'],
      ['Class / Section', record ? `${record.class} - ${record.section}` : '—'],
      ['Collected By', payment.recordedByName],
    ],
    lines: [{ description: feeDescription(record), amount: payment.amount }],
    totalLabel: 'Total Amount Paid',
    total: payment.amount,
    note: record && record.balance > 0 ? `Outstanding balance on this fee: ${fmtMoney(record.balance)}` : undefined,
    preparedBy: `Received by: ${payment.recordedByName}`,
    leftSign: 'Student / Guardian Signature',
    rightSign: 'Accountant Signature & Stamp',
  };
}

export function deskEntryDoc(entry: IDeskEntry, copyLabel: string): ReceiptDoc {
  const isVoucher = entry.kind === 'voucher';
  const strip: [string, string][] = [['Payment Mode', modeLabel(entry.paymentMode)]];
  if (entry.referenceNumber) strip.push(['Reference No.', entry.referenceNumber]);

  const parties: [string, string][] = isVoucher
    ? [['Paid To', entry.party], ['Purpose', entry.category]]
    : [['Received From', entry.party], ['Category', entry.category]];
  if (entry.remarks) parties.push(['Remarks', entry.remarks]);
  parties.push([isVoucher ? 'Prepared By' : 'Received By', entry.recordedByName]);

  return {
    title: isVoucher ? 'PAYMENT VOUCHER' : 'PAYMENT RECEIPT',
    copyLabel,
    numberLabel: isVoucher ? 'Voucher No.' : 'Receipt No.',
    number: entry.entryNumber,
    date: entry.entryDate,
    strip,
    parties,
    lines: [{ description: entry.category, amount: entry.amount }],
    totalLabel: isVoucher ? 'Total Amount Paid Out' : 'Total Amount Received',
    total: entry.amount,
    preparedBy: `${isVoucher ? 'Prepared' : 'Received'} by: ${entry.recordedByName}`,
    leftSign: isVoucher ? "Receiver's Signature" : 'Payer Signature',
    rightSign: isVoucher ? 'Authorised Signatory' : 'Accountant Signature & Stamp',
  };
}
