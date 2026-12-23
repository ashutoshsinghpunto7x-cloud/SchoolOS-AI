import { feeStructureRepository } from './fee-structure.repository';
import { feeDiscountRequestRepository } from './fee-discount-request.repository';
import { feeRepository } from './fee.repository';
import { studentRepository } from '../students/student.repository';
import { schoolClassRepository } from '../school-classes/school-class.repository';
import { ACADEMIC_MONTH_ORDER, calendarMonthIndex } from './fee.service';
import {
  upsertFeeStructureSchema, applyAllClassesFeeStructureSchema, createDiscountRequestSchema, reviewDiscountRequestSchema,
} from './fee-structure.validation';
import { IFeeStructure } from './fee-structure.model';
import { IFeeDiscountRequest } from './fee-discount-request.model';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { AuthContext } from '../../lib/auth-context';
import { auditService } from '../audit/audit.service';
import mongoose from 'mongoose';
import { FeeRecord, IFeeRecord, FeeStatus } from './fee.model';
import type { FeeHead } from './fee.model';
import { FeeDiscountRequest } from './fee-discount-request.model';
import { Student } from '../students/student.model';

/**
 * A tuition record re-priced with a new standing discount. A discount that
 * clears what is left marks the fee "waived" when nothing was ever paid on it
 * (it was forgiven, not paid) and "paid" when earlier payments settled the
 * rest; otherwise the record keeps an outstanding status.
 */
export function rediscountTuition(
  record: Pick<IFeeRecord, 'totalAmount' | 'fineAmount' | 'waivedAmount' | 'paidAmount' | 'status'>,
  discount: number,
): { balance: number; status: FeeStatus } {
  const balance = Math.max(0, Math.round((record.totalAmount + (record.fineAmount ?? 0) - discount - (record.waivedAmount ?? 0) - (record.paidAmount ?? 0)) * 100) / 100);
  if (balance === 0) return { balance, status: (record.paidAmount ?? 0) > 0 ? 'paid' : 'waived' };
  if ((record.paidAmount ?? 0) > 0) return { balance, status: 'partially_paid' };
  return { balance, status: record.status === 'overdue' ? 'overdue' : 'pending' };
}

/** A given academic month + "2024-25" → the actual calendar due date (10th of
 *  that month) — April..December fall in the year the academic year starts,
 *  January..March fall in the year after. A null month (a "whole year" head
 *  like Transport) is due at the very start of the academic year instead. */
function resolveDueDate(month: string | null, academicYear: string): Date {
  const startYear = parseInt(academicYear.slice(0, 4), 10);
  if (!month) return new Date(startYear, 3, 10); // April 10
  const idx = ACADEMIC_MONTH_ORDER.indexOf(month);
  const calendarYear = idx <= 8 ? startYear : startYear + 1;
  return new Date(calendarYear, calendarMonthIndex(month), 10);
}

/**
 * Saving an amount here isn't just a pricing-catalog edit — it immediately
 * creates or updates the actual billing record for every active student in
 * the class, so the Student Fee Ledger shows the new category right away
 * instead of the accountant having to separately "generate" anything.
 * Settled (paid/waived) records are never touched. Shared by both the
 * single-class upsert and the "apply to every class" builder.
 */
async function upsertForClass(
  cls: string, feeHead: FeeHead, academicYear: string, month: string | null, amount: number, ctx: AuthContext,
): Promise<IFeeStructure> {
  const structure = await feeStructureRepository.upsert(
    ctx.schoolId, cls, feeHead, academicYear, month, amount, ctx.displayName,
  );

  const [students, existingRecords] = await Promise.all([
    studentRepository.findActiveByClass(ctx.schoolId, cls),
    feeRepository.findByClassFeeHead(ctx.schoolId, cls, feeHead, academicYear, month),
  ]);
  const existingByStudent = new Map(existingRecords.map((r) => [r.studentId, r]));
  const dueDate = resolveDueDate(month, academicYear);

  let created = 0;
  let updated = 0;

  for (const student of students) {
    const studentId = String(student._id);
    const existing = existingByStudent.get(studentId);

    if (existing) {
      if (existing.status === 'paid' || existing.status === 'waived') continue;
      const newBalance = Math.max(0, amount + existing.fineAmount - existing.discountAmount - existing.waivedAmount - existing.paidAmount);
      await feeRepository.update(String((existing as unknown as { _id: { toString(): string } })._id), ctx.schoolId, {
        totalAmount: amount,
        balance: newBalance,
        status: newBalance === 0 ? 'paid' : existing.status,
        updatedBy: ctx.displayName,
      });
      updated++;
    } else {
      await feeRepository.create({
        studentId,
        studentName: student.fullName,
        admissionNumber: student.admissionNumber ?? '',
        class: student.class,
        section: student.section,
        schoolId: ctx.schoolId,
        feeHead,
        academicYear,
        month: month ?? undefined,
        dueDate,
        totalAmount: amount,
        discountAmount: 0,
        waivedAmount: 0,
        fineAmount: 0,
        paidAmount: 0,
        balance: amount,
        status: 'pending',
        createdBy: ctx.displayName,
      });
      created++;
    }
  }

  auditService.log({
    userId: ctx.userId, userDisplayName: ctx.displayName,
    action: 'fee.updated', resource: 'fee_structure', resourceId: `${cls}-${feeHead}-${academicYear}`,
    details: { class: cls, feeHead, amount, month, recordsCreated: created, recordsUpdated: updated },
    ip: ctx.ip, schoolId: ctx.schoolId,
  });

  return structure;
}

export const feeStructureService = {
  // ── Class Fee Structure ───────────────────────────────────────────────────

  async list(schoolId: string, academicYear?: string): Promise<IFeeStructure[]> {
    return feeStructureRepository.findAll(schoolId, academicYear);
  },

  /**
   * Saving an amount here isn't just a pricing-catalog edit — it immediately
   * creates or updates the actual billing record for every active student in
   * the class, so the Student Fee Ledger shows the new category right away
   * instead of the accountant having to separately "generate" anything.
   * Settled (paid/waived) records are never touched.
   */
  async upsert(rawInput: unknown, ctx: AuthContext): Promise<IFeeStructure> {
    const data = upsertFeeStructureSchema.parse(rawInput);
    return upsertForClass(data.class, data.feeHead, data.academicYear, data.month ?? null, data.amount, ctx);
  },

  /**
   * The "define once, apply to every class" fee structure builder — same
   * per-class billing logic as `upsert`, just looped over every class in the
   * school instead of requiring the accountant to repeat the same amount on
   * each class's page individually.
   */
  async applyToAllClasses(rawInput: unknown, ctx: AuthContext): Promise<{ classesUpdated: number }> {
    const data = applyAllClassesFeeStructureSchema.parse(rawInput);
    const month = data.month ?? null;
    const classes = await schoolClassRepository.findAll(ctx.schoolId);

    for (const cls of classes) {
      await upsertForClass(cls.name, data.feeHead, data.academicYear, month, data.amount, ctx);
    }

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'fee.updated', resource: 'fee_structure', resourceId: `ALL-${data.feeHead}-${data.academicYear}`,
      details: { feeHead: data.feeHead, amount: data.amount, month, classesUpdated: classes.length },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return { classesUpdated: classes.length };
  },

  /**
   * The current school-wide "template" — one amount per (feeHead, month),
   * read back from whichever class's records were most recently saved.
   * Classes normally converge to identical amounts via `applyToAllClasses`,
   * but if a single class was ever edited individually on the legacy
   * per-class page, its more recent value wins so the builder reflects the
   * true current state rather than silently overwriting it.
   */
  async getTemplate(schoolId: string, academicYear: string): Promise<IFeeStructure[]> {
    const all = await feeStructureRepository.findAll(schoolId, academicYear);
    const latestByKey = new Map<string, IFeeStructure>();
    for (const entry of all) {
      const key = `${entry.feeHead}::${entry.month ?? ''}`;
      const current = latestByKey.get(key);
      if (!current || new Date(entry.updatedAt) > new Date(current.updatedAt)) {
        latestByKey.set(key, entry);
      }
    }
    return [...latestByKey.values()];
  },

  async remove(id: string, ctx: AuthContext): Promise<void> {
    const deleted = await feeStructureRepository.remove(id, ctx.schoolId);
    if (!deleted) throw new NotFoundError('Fee structure entry');
  },

  // ── Discount Approval ──────────────────────────────────────────────────────

  async listPendingDiscounts(schoolId: string): Promise<IFeeDiscountRequest[]> {
    return feeDiscountRequestRepository.findPending(schoolId);
  },

  async listStudentDiscounts(studentId: string, ctx: AuthContext): Promise<IFeeDiscountRequest[]> {
    return feeDiscountRequestRepository.findByStudent(ctx.schoolId, studentId);
  },

  /** Accountant submits a discount for a student — takes effect only once the principal approves it, never immediately. */
  async createDiscountRequest(rawInput: unknown, ctx: AuthContext): Promise<IFeeDiscountRequest> {
    const data = createDiscountRequestSchema.parse(rawInput);

    const student = await studentRepository.findById(data.studentId, ctx.schoolId);
    if (!student) throw new NotFoundError('Student');

    const alreadyPending = await feeDiscountRequestRepository.hasPending(ctx.schoolId, data.studentId);
    if (alreadyPending) throw new ValidationError('This student already has a discount request awaiting approval.');

    const request = await feeDiscountRequestRepository.create({
      schoolId: ctx.schoolId,
      studentId: data.studentId,
      studentName: student.fullName,
      class: student.class,
      section: student.section,
      requestedAmount: data.requestedAmount,
      reason: data.reason,
      requestedByName: ctx.displayName,
    });

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'fee.discount_requested', resource: 'fee_discount_requests', resourceId: String((request as unknown as { _id: { toString(): string } })._id),
      details: { studentId: data.studentId, requestedAmount: data.requestedAmount },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return request;
  },

  /**
   * Approving sets the student's standing discount (applied automatically to
   * every future auto-generated monthly tuition record) and re-discounts the
   * student's currently outstanding TUITION records, so the very next
   * collection already shows the decided amount. Other fee heads (admission,
   * exam, transport…) are never touched: the concession is a monthly tuition
   * discount, exactly as future months apply it.
   *
   * The request is claimed with a status condition and every write runs in one
   * transaction, so two quick taps cannot both approve and a crash cannot leave
   * the student discounted with the fee records unchanged.
   */
  async approveDiscountRequest(id: string, rawInput: unknown, ctx: AuthContext): Promise<IFeeDiscountRequest> {
    const { reviewNote } = reviewDiscountRequestSchema.parse(rawInput);

    const request = await feeDiscountRequestRepository.findById(id, ctx.schoolId);
    if (!request) throw new NotFoundError('Discount request');
    if (request.status !== 'pending') throw new ValidationError('This request has already been reviewed.');

    let updated: IFeeDiscountRequest | null = null;
    const changed: Array<{ id: string; month?: string; before: number; after: number; status: string }> = [];
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        changed.length = 0;
        updated = await FeeDiscountRequest.findOneAndUpdate(
          { _id: id, schoolId: ctx.schoolId, status: 'pending' },
          { $set: { status: 'approved', reviewedByName: ctx.displayName, reviewNote, reviewedAt: new Date() } },
          { new: true, session },
        ).lean<IFeeDiscountRequest>();
        if (!updated) throw new ValidationError('This request has already been reviewed.');

        const student = await Student.findOneAndUpdate(
          { _id: request.studentId, schoolId: ctx.schoolId, isDeleted: false },
          { $set: { approvedDiscountAmount: request.requestedAmount, approvedDiscountReason: request.reason } },
          { new: true, session },
        ).lean();
        if (!student) throw new NotFoundError('Student');

        const outstanding = await FeeRecord.find({
          schoolId: ctx.schoolId, studentId: request.studentId, isDeleted: false,
          feeHead: 'tuition', status: { $nin: ['paid', 'waived'] },
        }).session(session).lean<IFeeRecord[]>();

        for (const record of outstanding) {
          const next = rediscountTuition(record, request.requestedAmount);
          await FeeRecord.updateOne(
            { _id: record._id, schoolId: ctx.schoolId },
            { $set: { discountAmount: request.requestedAmount, discountReason: request.reason, balance: next.balance, status: next.status, updatedBy: ctx.displayName } },
            { session },
          );
          changed.push({ id: String(record._id), month: record.month, before: record.balance, after: next.balance, status: next.status });
        }
      });
    } finally {
      await session.endSession();
    }

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'fee.discount_approved', resource: 'fee_discount_requests', resourceId: id,
      details: { studentId: request.studentId, amount: request.requestedAmount, tuitionRecordsChanged: changed },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated!;
  },

  async rejectDiscountRequest(id: string, rawInput: unknown, ctx: AuthContext): Promise<IFeeDiscountRequest> {
    const { reviewNote } = reviewDiscountRequestSchema.parse(rawInput);

    const request = await feeDiscountRequestRepository.findById(id, ctx.schoolId);
    if (!request) throw new NotFoundError('Discount request');
    if (request.status !== 'pending') throw new ValidationError('This request has already been reviewed.');

    // The status condition in markRejected means a request approved a moment ago is not overwritten.
    const updated = await feeDiscountRequestRepository.markRejected(id, ctx.schoolId, ctx.displayName, reviewNote);
    if (!updated) throw new ValidationError('This request has already been reviewed.');

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: 'fee.discount_rejected', resource: 'fee_discount_requests', resourceId: id,
      details: { studentId: request.studentId },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return updated;
  },
};
