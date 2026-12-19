import { z } from 'zod';
import type { AccountantHomeData, AccountantMoneyRow, FeeInvoiceResult } from '@schoolos/types';
import { FeeRecord, IFeeRecord } from '../fees/fee.model';
import { FeePayment, IFeePayment } from '../fees/fee.payment.model';
import { Student, IStudent } from '../students/student.model';
import { DeskEntry, IDeskEntry } from '../receipts-center/desk-entry.model';
import { ExpenseRecord, IExpenseRecord } from '../expenses/expense.model';
import { VendorPayment, IVendorPayment } from '../vendors/vendor.payment.model';
import { Vendor, IVendor } from '../vendors/vendor.model';
import { SalaryRecord, ISalaryRecord } from '../salary/salary.model';
import { AuthContext } from '../../lib/auth-context';
import { nextSequence } from '../../lib/counter.model';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { auditService } from '../audit/audit.service';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { resolveSchoolBrand } from '../receipts-center/receipt-branding';
import { createKit, drawReceipt, finish, modeLabel, MARGIN, CONTENT_W, RECEIPT_H } from '../receipts-center/pdf-kit';
import { feeDescription, feeReceiptDoc } from '../receipts-center/receipt-docs';
import {
  channelOf, findDefaulters, foldLines, homeWindow, joinPayments, makeClassLabel, ONLINE_MODE_LIST, summarizeMonth,
} from './accountant-home.util';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const printSchema = z.object({ paymentIds: z.array(objectId).min(1).max(200) });
const givenSchema = printSchema.extend({ given: z.boolean() });
const invoiceSchema = z.object({
  studentId: objectId,
  feeRecordIds: z.array(objectId).min(1, 'Choose at least one fee').max(60),
  lateFee: z.number().min(0).max(100_000).optional(),
});

const UNPAID = ['pending', 'partially_paid', 'overdue'];

/** Indian financial-year tag, e.g. 17 Dec 2026 → "2627". */
function financialYearTag(today: string): string {
  const [y, m] = today.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}

export const accountantHomeService = {
  async getHome(ctx: AuthContext): Promise<AccountantHomeData> {
    const w = homeWindow(new Date());
    const base = { schoolId: ctx.schoolId, isDeleted: false };
    const todayRange = { $gte: w.dayStart, $lt: w.dayEnd };

    const [dueThisMonth, overdue, payments, deskEntries, expenses, vendorPayments, salaries, toGive] = await Promise.all([
      FeeRecord.find({ ...base, dueDate: { $gte: w.monthStartAt, $lt: w.monthEndAt } })
        .select('studentId class section paidAmount balance').lean<IFeeRecord[]>(),
      FeeRecord.find({ ...base, status: { $in: UNPAID }, balance: { $gt: 0 }, dueDate: { $lt: w.dayStart } })
        .select('studentId studentName class section balance dueDate').sort({ dueDate: -1 }).lean<IFeeRecord[]>(),
      // Same "today" rule as the rest of the fee desk: when it was entered, not the back-datable payment date.
      FeePayment.find({ ...base, createdAt: todayRange }).sort({ createdAt: -1 }).lean<IFeePayment[]>(),
      DeskEntry.find({ ...base, entryDate: todayRange }).sort({ entryDate: -1 }).lean<IDeskEntry[]>(),
      ExpenseRecord.find({ ...base, createdAt: todayRange }).sort({ createdAt: -1 }).lean<IExpenseRecord[]>(),
      VendorPayment.find({ ...base, createdAt: todayRange }).sort({ createdAt: -1 }).lean<IVendorPayment[]>(),
      SalaryRecord.find({ ...base, status: 'paid', paidDate: todayRange }).sort({ updatedAt: -1 }).lean<ISalaryRecord[]>(),
      FeePayment.find({
        ...base,
        createdAt: { $gte: w.receiptsFrom },
        paymentMode: { $in: ONLINE_MODE_LIST },
        receiptGivenAt: { $exists: false },
      }).sort({ createdAt: -1 }).limit(500).lean<IFeePayment[]>(),
    ]);

    const recordIds = [...new Set([...payments, ...toGive].map((p) => p.feeRecordId))];
    const vendorIds = [...new Set(vendorPayments.map((p) => p.vendorId))];
    const overdueStudentIds = [...new Set(overdue.map((r) => r.studentId))];
    const [records, vendors, students] = await Promise.all([
      FeeRecord.find({ schoolId: ctx.schoolId, _id: { $in: recordIds } }).select('studentName class section').lean<IFeeRecord[]>(),
      Vendor.find({ schoolId: ctx.schoolId, _id: { $in: vendorIds } }).select('name').lean<IVendor[]>(),
      Student.find({ schoolId: ctx.schoolId, _id: { $in: overdueStudentIds } }).select('parentPhone alternatePhone').lean<IStudent[]>(),
    ]);
    const recordById = new Map(records.map((r) => [String(r._id), r]));
    const vendorById = new Map(vendors.map((v) => [String(v._id), v.name]));
    const phoneByStudent = new Map(students.map((s) => [String(s._id), s.parentPhone || s.alternatePhone]));

    const label = makeClassLabel([...dueThisMonth, ...overdue, ...records]);
    const who = (p: IFeePayment) => {
      const r = recordById.get(p.feeRecordId);
      return { studentName: r?.studentName ?? 'Student', classLabel: r ? label(r.class, r.section) : '' };
    };
    const mode = (m?: string) => ({ channel: channelOf(m), modeLabel: m ? modeLabel(m) : 'Not set' });
    const byTime = (a: AccountantMoneyRow, b: AccountantMoneyRow) => b.at.localeCompare(a.at);

    const cameIn: AccountantMoneyRow[] = [
      ...joinPayments(payments).map(({ first, ids, amount }) => ({
        id: ids[0], kind: 'fee' as const, title: who(first).studentName, detail: `Class ${who(first).classLabel}`.trim(),
        ...mode(first.paymentMode), amount, at: first.createdAt.toISOString(), paymentIds: ids,
      })),
      ...deskEntries.filter((e) => e.kind === 'other_receipt').map((e) => ({
        id: String(e._id), kind: 'other' as const, title: e.party, detail: e.category,
        ...mode(e.paymentMode), amount: e.amount, at: e.entryDate.toISOString(),
      })),
    ].sort(byTime);

    const wentOut: AccountantMoneyRow[] = [
      ...expenses.map((e) => ({
        id: String(e._id), kind: 'expense' as const, title: e.title, detail: 'Expense',
        ...mode(e.paymentMode), amount: e.amount, at: e.createdAt.toISOString(),
      })),
      ...vendorPayments.map((p) => ({
        id: String(p._id), kind: 'vendor' as const, title: vendorById.get(p.vendorId) ?? 'Vendor', detail: 'Vendor',
        ...mode(p.paymentMode), amount: p.amount, at: p.createdAt.toISOString(),
      })),
      ...deskEntries.filter((e) => e.kind === 'voucher').map((e) => ({
        id: String(e._id), kind: 'voucher' as const, title: e.party, detail: e.category,
        ...mode(e.paymentMode), amount: e.amount, at: e.entryDate.toISOString(),
      })),
      ...salaries.map((s) => ({
        id: String(s._id), kind: 'salary' as const, title: s.employeeName, detail: `${s.month} salary`,
        ...mode(s.paymentMode), amount: Math.max(0, s.amount - (s.lwpAmount ?? 0)), at: s.updatedAt.toISOString(),
      })),
    ].sort(byTime);

    const total = (rows: AccountantMoneyRow[], keep: (r: AccountantMoneyRow) => boolean = () => true) =>
      rows.reduce((s, r) => (keep(r) ? s + r.amount : s), 0);
    const isCash = (r: AccountantMoneyRow) => r.modeLabel === modeLabel('cash');

    return {
      today: w.today,
      monthEnd: w.monthEnd,
      fees: summarizeMonth(dueThisMonth, label),
      defaulters: findDefaulters(overdue, phoneByStudent, label),
      money: {
        online: total(cameIn, (r) => r.channel === 'online'),
        counter: total(cameIn, (r) => r.channel === 'counter'),
        paidOut: total(wentOut),
        cashBox: total(cameIn, isCash) - total(wentOut, isCash),
        cameIn,
        wentOut,
      },
      receiptsToGive: joinPayments(toGive).map(({ first, ids, amount }) => ({
        paymentIds: ids, ...who(first), amount, at: first.createdAt.toISOString(),
      })),
    };
  },

  /** Official receipts for the chosen payments, two to an A4 page, ready to cut and hand over. */
  async printReceipts(rawInput: unknown, ctx: AuthContext): Promise<Buffer> {
    const { paymentIds } = printSchema.parse(rawInput);
    const found = await FeePayment.find({ _id: { $in: paymentIds }, schoolId: ctx.schoolId, isDeleted: false }).lean<IFeePayment[]>();
    if (!found.length) throw new NotFoundError('Receipt');
    const order = new Map(paymentIds.map((id, i) => [id, i]));
    const payments = found.sort((a, b) => (order.get(String(a._id)) ?? 0) - (order.get(String(b._id)) ?? 0));

    const [records, students, settings] = await Promise.all([
      FeeRecord.find({ _id: { $in: payments.map((p) => p.feeRecordId) }, schoolId: ctx.schoolId }).lean<IFeeRecord[]>(),
      Student.find({ _id: { $in: payments.map((p) => p.studentId) }, schoolId: ctx.schoolId }).lean<IStudent[]>(),
      schoolSettingsService.getSettings(ctx.schoolId),
    ]);
    const recordById = new Map(records.map((r) => [String(r._id), r]));
    const studentById = new Map(students.map((s) => [String(s._id), s]));

    const title = payments.length === 1 ? `Fee Receipt ${payments[0].receiptNumber ?? ''}`.trim() : 'Fee Receipts';
    const kit = createKit({ title }, resolveSchoolBrand(settings));
    payments.forEach((p, i) => {
      const lower = i % 2 === 1;
      if (i > 0 && !lower) kit.doc.addPage();
      const doc = feeReceiptDoc(recordById.get(p.feeRecordId), p, studentById.get(p.studentId), 'Parent Copy');
      drawReceipt(kit, doc, MARGIN, 36 + (lower ? RECEIPT_H + 26 : 0), CONTENT_W);
    });
    return finish(kit.doc);
  },

  async markReceiptsGiven(rawInput: unknown, ctx: AuthContext): Promise<void> {
    const { paymentIds, given } = givenSchema.parse(rawInput);
    await FeePayment.updateMany(
      { _id: { $in: paymentIds }, schoolId: ctx.schoolId, isDeleted: false },
      given ? { $set: { receiptGivenAt: new Date() } } : { $unset: { receiptGivenAt: 1 } },
    );
  },

  /** A numbered bill for the fees a student still owes. It records nothing as paid. */
  async createFeeInvoice(rawInput: unknown, ctx: AuthContext): Promise<FeeInvoiceResult> {
    const input = invoiceSchema.parse(rawInput);
    const [student, records, settings] = await Promise.all([
      Student.findOne({ _id: input.studentId, schoolId: ctx.schoolId, isDeleted: false }).lean<IStudent>(),
      FeeRecord.find({
        _id: { $in: input.feeRecordIds },
        studentId: input.studentId,
        schoolId: ctx.schoolId,
        isDeleted: false,
        status: { $in: UNPAID },
        balance: { $gt: 0 },
      }).sort({ dueDate: 1 }).lean<IFeeRecord[]>(),
      schoolSettingsService.getSettings(ctx.schoolId),
    ]);
    if (!student) throw new NotFoundError('Student');
    if (records.length !== new Set(input.feeRecordIds).size) {
      throw new ValidationError('One of these fees was just paid or changed. Refresh and try again.');
    }

    const lateFee = input.lateFee ?? 0;
    const lines = records.map((r) => ({ description: feeDescription(r), amount: r.balance }));
    if (lateFee > 0) lines.push({ description: 'Late fee', amount: lateFee });
    const total = lines.reduce((s, l) => s + l.amount, 0);

    const now = new Date();
    const seq = await nextSequence(`feeInvoice:${ctx.schoolId}`);
    const invoiceNumber = `INV-${financialYearTag(homeWindow(now).today)}-${String(seq).padStart(5, '0')}`;

    const kit = createKit({ title: invoiceNumber }, resolveSchoolBrand(settings));
    drawReceipt(kit, {
      title: 'FEE INVOICE',
      copyLabel: 'Parent Copy',
      numberLabel: 'Invoice No.',
      number: invoiceNumber,
      date: now,
      strip: [['Academic Year', records[0].academicYear], ['Status', 'To be paid']],
      parties: [
        ['Student Name', student.fullName],
        ['Admission No.', student.admissionNumber],
        ["Father's Name", student.fatherName || student.motherName || '—'],
        ['Class / Section', `${student.class} - ${student.section}`],
      ],
      lines: foldLines(lines),
      totalLabel: 'Total Amount Due',
      total,
      note: 'This is a bill, not a receipt. Please collect a receipt after paying.',
      preparedBy: `Prepared by: ${ctx.displayName}`,
      leftSign: 'Parent / Guardian Signature',
      rightSign: 'Accountant Signature & Stamp',
    }, MARGIN, 44, CONTENT_W);
    const pdf = await finish(kit.doc);

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'fee.invoice_created', resource: 'fees', resourceId: input.studentId,
      details: { invoiceNumber, total, lateFee, feeRecordIds: input.feeRecordIds },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return { invoiceNumber, total, pdfBase64: pdf.toString('base64') };
  },
};
