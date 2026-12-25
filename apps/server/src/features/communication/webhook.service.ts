import crypto from 'node:crypto';
import { env } from '../../config/env';
import { logger } from '../../lib/logger';
import { notificationLogRepository } from './notification-log.repository';
import { auditService } from '../audit/audit.service';
import { Communication, CommStatus } from '../communications/communication.model';
import { chargeFromMeta, MetaPricing } from './whatsapp-cost';

interface MetaStatusEntry {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
  errors?: Array<{ title?: string; message?: string }>;
  /** What Meta charges for it. Comes with "sent", "delivered" or "read". */
  pricing?: MetaPricing;
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        statuses?: MetaStatusEntry[];
        messages?: Array<{ from: string; id: string; type: string }>;
      };
    }>;
  }>;
}

const MAPPED = { sent: 'SENT', delivered: 'DELIVERED', read: 'READ', failed: 'FAILED' } as const;

/** Messages typed on the reception and student screens are kept in Communication, not in the notification log. */
async function updateDirectMessage(status: MetaStatusEntry): Promise<boolean> {
  const to = MAPPED[status.status];
  const from: CommStatus[] = to === 'READ' ? ['PENDING', 'COMPLETED', 'DELIVERED', 'FAILED'] : to === 'DELIVERED' ? ['PENDING', 'COMPLETED', 'FAILED'] : ['PENDING', 'COMPLETED'];
  const charge = chargeFromMeta(status.pricing);
  const error = status.errors?.[0]?.message;
  const doc = await Communication.findOneAndUpdate(
    { 'metadata.metaMessageId': String(status.id) },
    [{
      $set: {
        ...(to === 'SENT' ? {} : { status: { $cond: [{ $in: ['$status', from] }, to, '$status'] } }),
        updatedAt: '$$NOW',
        ...(error ? { 'metadata.errorMessage': { $literal: error } } : {}),
        ...(charge ? { 'metadata.waCategory': { $literal: charge.waCategory }, 'metadata.costInr': charge.costInr, 'metadata.costConfirmed': true } : {}),
      },
    }],
    { new: true },
  );
  return !!doc;
}

/** One report. False when no message of ours has that id (yet). */
async function applyStatus(status: MetaStatusEntry): Promise<boolean> {
  const mapped = MAPPED[status.status];
  if (!mapped) return true; // a kind of report we do not use
  const errorMessage = status.errors?.[0]?.message;
  const updated = await notificationLogRepository.updateDeliveryStatus(String(status.id), mapped, { errorMessage, charge: chargeFromMeta(status.pricing) });
  if (!updated) return updateDirectMessage(status);
  if (mapped === 'FAILED') {
    auditService.log({
      userId: 'system',
      userDisplayName: 'Meta WhatsApp Webhook',
      action: 'notification.webhook_received',
      resource: 'notification_log',
      resourceId: updated._id.toString(),
      details: { status: mapped, errorMessage },
      schoolId: updated.schoolId,
    });
  }
  return true;
}

/** Meta can report on a message before we have finished saving it. */
const SAVE_GRACE_MS = 1_500;

/** Meta signs the exact bytes it sends: `X-Hub-Signature-256: sha256=<hex HMAC>`, keyed with the App Secret. */
export function isFromMeta(rawBody: Buffer | undefined, signature: string | undefined, appSecret: string | undefined): boolean {
  if (!appSecret || !rawBody || !signature) return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(signature);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export const webhookService = {
  /** Whether a POST may be trusted. Refuses everything until WHATSAPP_APP_SECRET is set. */
  isTrusted(rawBody: Buffer | undefined, signature: string | undefined): boolean {
    if (isFromMeta(rawBody, signature, env.WHATSAPP_APP_SECRET)) return true;
    logger.warn(env.WHATSAPP_APP_SECRET
      ? '[WhatsAppWebhook] Refused an update without a valid Meta signature'
      : '[WhatsAppWebhook] Refused an update: WHATSAPP_APP_SECRET is not set');
    return false;
  },

  /** GET verification handshake Meta performs once when the webhook URL is registered. */
  verify(mode: string, token: string, challenge: string): string | null {
    if (mode === 'subscribe' && token === env.WHATSAPP_VERIFY_TOKEN) return challenge;
    return null;
  },

  /** POST — delivery/read status updates and (optionally) inbound messages. Always
   *  responds 200 quickly; Meta retries with backoff if it doesn't get one. */
  async handleIncoming(payload: MetaWebhookPayload): Promise<void> {
    const changes = payload.entry?.flatMap((e) => e.changes ?? []) ?? [];

    let waiting: MetaStatusEntry[] = [];
    for (const status of changes.flatMap((c) => c.value?.statuses ?? [])) {
      if (!(await applyStatus(status))) waiting.push(status);
    }
    if (waiting.length) {
      await new Promise((resolve) => setTimeout(resolve, SAVE_GRACE_MS));
      const retry = waiting;
      waiting = [];
      for (const status of retry) if (!(await applyStatus(status))) waiting.push(status);
      if (waiting.length) logger.warn('[WhatsAppWebhook] Status update for unknown message id', { ids: waiting.map((s) => s.id).slice(0, 5), count: waiting.length });
    }

    for (const change of changes) {
      for (const message of change.value?.messages ?? []) {
        // Inbound parent replies aren't routed anywhere yet (no two-way conversation
        // feature exists) — logged so they're at least visible, never dropped silently.
        logger.info('[WhatsAppWebhook] Inbound message received', { from: message.from, type: message.type, id: message.id });
      }
    }
  },
};
