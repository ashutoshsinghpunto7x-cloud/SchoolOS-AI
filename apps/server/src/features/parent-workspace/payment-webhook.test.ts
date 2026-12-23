import crypto from 'crypto';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../integrations/integration.repository', () => ({ integrationRepository: { findAll: vi.fn() } }));
vi.mock('../integrations/credentials/credential.service', () => ({ credentialService: { decryptObject: vi.fn() } }));
vi.mock('../fees/fee.repository', () => ({ feeRepository: { findById: vi.fn() } }));
vi.mock('../fees/fee.service', () => ({ feeService: { recordPayment: vi.fn() } }));
vi.mock('../fees/fee.payment.repository', () => ({ feePaymentRepository: { findByIdempotencyKey: vi.fn() } }));
vi.mock('../attendance/attendance.repository', () => ({ attendanceRepository: { todayString: () => '2026-12-23' } }));
vi.mock('./parent-payment.model', () => ({ ParentPaymentOrder: { findOne: vi.fn(), updateOne: vi.fn() } }));

import { integrationRepository } from '../integrations/integration.repository';
import { credentialService } from '../integrations/credentials/credential.service';
import { feeRepository } from '../fees/fee.repository';
import { feeService } from '../fees/fee.service';
import { feePaymentRepository } from '../fees/fee.payment.repository';
import { ParentPaymentOrder } from './parent-payment.model';
import { parentPaymentService, isValidWebhookSignature } from './parent-payment.service';

const SECRET = 'whsec_test';
const sign = (body: string) => crypto.createHmac('sha256', SECRET).update(body).digest('hex');
const body = (event = 'payment.captured') => JSON.stringify({
  event,
  payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', amount: 150000, status: 'captured' } } },
});

const order = {
  _id: 'o1', schoolId: 's1', userId: 'parent1', gatewayOrderId: 'order_1', amount: 1500, status: 'created',
  shares: [{ feeRecordId: 'f1', studentId: 'st1', amount: 1500 }],
};

describe('Razorpay webhook (F6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(integrationRepository.findAll).mockResolvedValue([{ providerKey: 'razorpay', credentialsEncrypted: 'x' }] as never);
    vi.mocked(credentialService.decryptObject).mockReturnValue({ keyId: 'rzp_test_1', keySecret: 'k', webhookSecret: SECRET });
    vi.mocked(ParentPaymentOrder.findOne).mockResolvedValue({ ...order } as never);
    vi.mocked(feeRepository.findById).mockResolvedValue({ balance: 1500 } as never);
    vi.mocked(feePaymentRepository.findByIdempotencyKey).mockResolvedValue(null);
  });

  it('checks the signature over the raw bytes', () => {
    expect(isValidWebhookSignature(body(), sign(body()), SECRET)).toBe(true);
    expect(isValidWebhookSignature(body(), sign(body() + ' '), SECRET)).toBe(false);
    expect(isValidWebhookSignature(body(), 'short', SECRET)).toBe(false);
  });

  it('rejects an unsigned or wrongly signed call and enters nothing', async () => {
    await expect(parentPaymentService.handleWebhook('s1', Buffer.from(body()), 'bad')).rejects.toThrow(/signature/);
    await expect(parentPaymentService.handleWebhook('s1', Buffer.from(body()), undefined)).rejects.toThrow(/signature/);
    expect(feeService.recordPayment).not.toHaveBeenCalled();
  });

  it('enters a captured payment once, against the order the parent created', async () => {
    const raw = body();
    const out = await parentPaymentService.handleWebhook('s1', Buffer.from(raw), sign(raw));
    expect(out.handled).toBe(true);
    expect(feeService.recordPayment).toHaveBeenCalledTimes(1);
    expect(vi.mocked(feeService.recordPayment).mock.calls[0][0]).toMatchObject({
      feeRecordId: 'f1', amount: 1500, paymentMode: 'online', idempotencyKey: 'rzp:pay_1:f1',
    });
    expect(ParentPaymentOrder.updateOne).toHaveBeenCalledWith({ _id: 'o1' }, { $set: { status: 'paid', gatewayPaymentId: 'pay_1' } });
  });

  it('skips orders already settled by the app, and unrelated events', async () => {
    vi.mocked(ParentPaymentOrder.findOne).mockResolvedValue({ ...order, status: 'paid' } as never);
    const raw = body();
    expect((await parentPaymentService.handleWebhook('s1', Buffer.from(raw), sign(raw))).reason).toBe('already settled');
    const other = body('refund.created');
    expect((await parentPaymentService.handleWebhook('s1', Buffer.from(other), sign(other))).handled).toBe(false);
    expect(feeService.recordPayment).not.toHaveBeenCalled();
  });

  it('refuses when the school has not saved a webhook secret', async () => {
    vi.mocked(credentialService.decryptObject).mockReturnValue({ keyId: 'rzp_test_1', keySecret: 'k' });
    const raw = body();
    await expect(parentPaymentService.handleWebhook('s1', Buffer.from(raw), sign(raw))).rejects.toThrow(/not set up/);
  });
});
