import crypto from 'crypto';
import { z } from 'zod';
import { feeRepository } from '../fees/fee.repository';
import { feeService } from '../fees/fee.service';
import { feePaymentRepository } from '../fees/fee.payment.repository';
import { integrationRepository } from '../integrations/integration.repository';
import { credentialService } from '../integrations/credentials/credential.service';
import { attendanceRepository } from '../attendance/attendance.repository';
import { AuthContext } from '../../lib/auth-context';
import { logger } from '../../lib/logger';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { ParentPaymentOrder, IParentPaymentOrder } from './parent-payment.model';
import { splitAmount } from './parent-text.util';

// Uses the Razorpay keys the school saved under Integrations. Card and UPI details
// are typed on Razorpay's own page; they never reach this server.

interface Keys {
  keyId: string;
  keySecret: string;
}

const createSchema = z.object({
  feeIds: z.array(z.string().min(1)).min(1).max(60),
  /** Less than the full balance of `feeIds`; oldest dues are covered first. */
  amount: z.number().min(1).multipleOf(0.01).optional(),
});

const verifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

interface GatewayPayment {
  id: string;
  order_id: string;
  amount: number;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
}

async function keysFor(schoolId: string): Promise<Keys | null> {
  const enabled = await integrationRepository.findAll(schoolId, { providerType: 'payment', enabled: true });
  const row = enabled.find((i) => i.providerKey === 'razorpay');
  if (!row) return null;
  try {
    const { keyId, keySecret } = credentialService.decryptObject(row.credentialsEncrypted) as Partial<Keys>;
    if (!keyId || !keySecret) return null;
    // Test keys take no real money, so they must never mark a real fee as paid.
    if (process.env.NODE_ENV === 'production' && !keyId.startsWith('rzp_live_')) return null;
    return { keyId, keySecret };
  } catch (err) {
    logger.error('[ParentPayment] Could not read the Razorpay keys', { schoolId, err });
    return null;
  }
}

async function razorpay<T>(keys: Keys, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${keys.keyId}:${keys.keySecret}`).toString('base64')}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Razorpay ${path} answered ${res.status}`);
  return res.json() as Promise<T>;
}

export function isValidSignature(orderId: string, paymentId: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex'));
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/** Enters a received payment in the fee ledger. Safe to run twice for one payment. */
async function settle(order: IParentPaymentOrder, payment: GatewayPayment, keys: Keys, ctx: AuthContext): Promise<void> {
  const paise = Math.round(order.amount * 100);
  if (payment.order_id !== order.gatewayOrderId || payment.amount !== paise) {
    throw new ValidationError('This payment does not match the order');
  }
  if (payment.status === 'authorized') {
    await razorpay(keys, `/payments/${payment.id}/capture`, { amount: paise, currency: 'INR' });
  } else if (payment.status !== 'captured') {
    throw new ValidationError('The payment has not gone through');
  }

  let unmatched = 0;
  for (const share of order.shares) {
    const idempotencyKey = `rzp:${payment.id}:${share.feeRecordId}`;
    if (await feePaymentRepository.findByIdempotencyKey(order.schoolId, idempotencyKey)) continue;
    // The office may have taken cash for the same fee in the meantime.
    const fee = await feeRepository.findById(share.feeRecordId, order.schoolId);
    const amount = Math.min(share.amount, fee?.balance ?? 0);
    unmatched += share.amount - amount;
    if (amount <= 0) continue;
    try {
      await feeService.recordPayment({
        feeRecordId: share.feeRecordId,
        amount,
        paymentDate: attendanceRepository.todayString(),
        paymentMode: 'online',
        referenceNumber: payment.id,
        remarks: 'Paid by parent in the app',
        idempotencyKey,
      }, ctx);
    } catch (err) {
      // A second tab or the recovery check may have entered it first.
      if (await feePaymentRepository.findByIdempotencyKey(order.schoolId, idempotencyKey)) continue;
      logger.error('[ParentPayment] Payment received but not entered', { orderId: String(order._id), feeRecordId: share.feeRecordId, err });
      unmatched += amount;
    }
  }

  const status = unmatched > 0.01 ? 'needs_review' : 'paid';
  if (status === 'needs_review') {
    logger.error('[ParentPayment] Payment needs matching by the office', { orderId: String(order._id), paymentId: payment.id, unmatched });
  }
  await ParentPaymentOrder.updateOne({ _id: order._id }, { $set: { status, gatewayPaymentId: payment.id } });
}

export const parentPaymentService = {
  async isAvailable(schoolId: string): Promise<boolean> {
    return (await keysFor(schoolId)) !== null;
  },

  async createOrder(rawInput: unknown, childIds: string[], ctx: AuthContext) {
    const input = createSchema.parse(rawInput);
    const keys = await keysFor(ctx.schoolId);
    if (!keys) throw new ValidationError('Online payment is not switched on for this school');

    const wanted = new Set(input.feeIds);
    const all = (await Promise.all(childIds.map((id) => feeRepository.findByStudent(ctx.schoolId, id)))).flat();
    const fees = all.filter((f) => wanted.has(String(f._id)) && f.balance > 0 && f.status !== 'waived');
    if (fees.length !== wanted.size) throw new ValidationError('One of these fees is already paid. Please refresh and try again.');

    const total = Math.round(fees.reduce((s, f) => s + f.balance, 0) * 100) / 100;
    const amount = input.amount ?? total;
    if (amount > total) throw new ValidationError(`The amount is more than what is due (₹${total.toLocaleString('en-IN')})`);

    const order = await razorpay<{ id: string }>(keys, '/orders', {
      amount: Math.round(amount * 100), currency: 'INR', payment_capture: 1,
    });
    await ParentPaymentOrder.create({
      schoolId: ctx.schoolId,
      userId: ctx.userId,
      gatewayOrderId: order.id,
      amount,
      shares: splitAmount(amount, fees.map((f) => ({
        _id: String(f._id), studentId: f.studentId, balance: f.balance, dueDate: f.dueDate,
      }))),
    });
    return { orderId: order.id, keyId: keys.keyId, amount };
  },

  async verify(rawInput: unknown, ctx: AuthContext) {
    const input = verifySchema.parse(rawInput);
    const order = await ParentPaymentOrder.findOne({
      schoolId: ctx.schoolId, userId: ctx.userId, gatewayOrderId: input.razorpay_order_id,
    });
    if (!order) throw new NotFoundError('Payment');
    const keys = await keysFor(ctx.schoolId);
    if (!keys) throw new ValidationError('Online payment is not switched on for this school');
    if (!isValidSignature(order.gatewayOrderId, input.razorpay_payment_id, input.razorpay_signature, keys.keySecret)) {
      throw new ValidationError('This payment could not be confirmed');
    }
    if (order.status === 'created') {
      const payment = await razorpay<GatewayPayment>(keys, `/payments/${encodeURIComponent(input.razorpay_payment_id)}`);
      await settle(order, payment, keys, ctx);
    }
    const rows = await Promise.all(order.shares.map((s) =>
      feePaymentRepository.findByIdempotencyKey(ctx.schoolId, `rzp:${input.razorpay_payment_id}:${s.feeRecordId}`)));
    return { amount: order.amount, paymentIds: rows.flatMap((p) => (p ? [String(p._id)] : [])) };
  },

  /** Finds payments that went through but whose app closed before telling us. */
  async recoverUnfinished(ctx: AuthContext): Promise<void> {
    const open = await ParentPaymentOrder.find({
      schoolId: ctx.schoolId, userId: ctx.userId, status: 'created',
      createdAt: { $gte: new Date(Date.now() - 3 * 86_400_000) },
    }).sort({ createdAt: -1 }).limit(3);
    if (open.length === 0) return;
    const keys = await keysFor(ctx.schoolId);
    if (!keys) return;
    for (const order of open) {
      try {
        const { items } = await razorpay<{ items: GatewayPayment[] }>(keys, `/orders/${order.gatewayOrderId}/payments`);
        const done = items.find((p) => p.status === 'captured' || p.status === 'authorized');
        if (done) await settle(order, done, keys, ctx);
      } catch (err) {
        logger.warn('[ParentPayment] Could not check an unfinished payment', { orderId: String(order._id), err });
      }
    }
  },
};
