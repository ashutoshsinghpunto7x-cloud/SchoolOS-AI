import { FeeRecord } from './fee.model';
import { logger } from '../../lib/logger';

/**
 * Dues of a student who was deleted from the roster.
 *
 * Deleting a student used to leave their fee records untouched, so their
 * unpaid fees stayed in every outstanding / overdue / collection-rate figure
 * and on the balance sheet (on the live school, all ₹10 L "outstanding" was
 * owed by deleted students). A deleted student is a roster correction, not a
 * debtor, so their open dues are closed:
 *   - nothing paid yet   → the fee entry is cancelled (soft-deleted);
 *   - partly paid        → the paid money stays (it is real income); the rest is waived.
 * Every change is tagged `closedReason: 'student_removed'` so it can be found
 * and reversed. Withdrawn / TC-issued students are NOT touched: their dues
 * are still owed.
 */
export const REMOVED_STUDENT_REASON = 'student_removed';

export interface DueLike {
  _id: unknown;
  status: string;
  paidAmount?: number;
  balance?: number;
  waivedAmount?: number;
}

export interface DueClosurePlan {
  cancel: string[];
  waive: { id: string; waivedAmount: number; amount: number }[];
  cancelledAmount: number;
  waivedAmount: number;
}

export function planDueClosure(records: DueLike[]): DueClosurePlan {
  const plan: DueClosurePlan = { cancel: [], waive: [], cancelledAmount: 0, waivedAmount: 0 };
  for (const r of records) {
    const balance = Math.max(0, r.balance ?? 0);
    if (r.status === 'paid' || r.status === 'waived' || balance <= 0) continue;
    if ((r.paidAmount ?? 0) <= 0) {
      plan.cancel.push(String(r._id));
      plan.cancelledAmount += balance;
    } else {
      plan.waive.push({ id: String(r._id), waivedAmount: (r.waivedAmount ?? 0) + balance, amount: balance });
      plan.waivedAmount += balance;
    }
  }
  plan.cancelledAmount = Math.round(plan.cancelledAmount * 100) / 100;
  plan.waivedAmount = Math.round(plan.waivedAmount * 100) / 100;
  return plan;
}

export async function applyDueClosure(schoolId: string, plan: DueClosurePlan, by: string): Promise<void> {
  const now = new Date();
  if (plan.cancel.length) {
    await FeeRecord.updateMany(
      { _id: { $in: plan.cancel }, schoolId, isDeleted: false, paidAmount: { $lte: 0 } },
      { $set: { isDeleted: true, deletedAt: now, deletedBy: by, closedReason: REMOVED_STUDENT_REASON, updatedBy: by } },
    );
  }
  for (const w of plan.waive) {
    await FeeRecord.updateOne(
      { _id: w.id, schoolId, isDeleted: false, status: { $nin: ['paid', 'waived'] } },
      { $set: { waivedAmount: w.waivedAmount, balance: 0, status: 'paid', closedReason: REMOVED_STUDENT_REASON, updatedBy: by } },
    );
  }
}

/** Closes the open dues of one deleted student. Never throws (the delete already happened). */
export async function closeDuesOfRemovedStudent(schoolId: string, studentId: string, by: string): Promise<DueClosurePlan | null> {
  try {
    const records = await FeeRecord.find({ schoolId, studentId, isDeleted: false })
      .select('status paidAmount balance waivedAmount').lean<DueLike[]>();
    const plan = planDueClosure(records);
    if (plan.cancel.length || plan.waive.length) await applyDueClosure(schoolId, plan, by);
    return plan;
  } catch (err) {
    logger.error('Could not close the dues of a deleted student', { schoolId, studentId, err });
    return null;
  }
}
