import { Router, type Request, type Response } from 'express';
import { parentPaymentService } from './parent-payment.service';
import { logger } from '../../lib/logger';

/**
 * Public, signature-checked Razorpay webhook (no login: Razorpay calls it).
 * Set in the Razorpay dashboard as
 *   POST <api>/api/v1/payment-webhooks/razorpay/<schoolId>
 * with events payment.captured and order.paid, and the same secret saved as
 * "Webhook Secret" under Integrations → Razorpay.
 */
const router = Router();

router.post('/razorpay/:schoolId', async (req: Request, res: Response) => {
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  const signature = req.header('x-razorpay-signature') ?? undefined;
  try {
    const result = await parentPaymentService.handleWebhook(req.params.schoolId, raw, signature);
    res.status(200).json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook failed';
    // Bad signature / not configured → 400 (Razorpay shows it as failed and
    // does not retry forever). Anything else → 500 so Razorpay retries.
    const isClientError = /signature|not set up|Bad webhook|does not match|not gone through/i.test(message);
    if (!isClientError) logger.error('[ParentPayment] Webhook failed', { schoolId: req.params.schoolId, err });
    res.status(isClientError ? 400 : 500).json({ ok: false, message });
  }
});

export default router;
