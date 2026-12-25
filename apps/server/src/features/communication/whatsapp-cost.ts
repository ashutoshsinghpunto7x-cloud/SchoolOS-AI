import { env } from '../../config/env';
import { NotificationType } from './notification-types';
import { WHATSAPP_TEMPLATE_CATALOG } from './providers/whatsapp-template-catalog';

// ── What a WhatsApp message costs ────────────────────────────────────────────
// Meta charges per delivered message, by category. When a message is sent we note our
// estimate; Meta's own status report then says which category it was and whether it was
// charged, and that replaces the estimate (webhook.service). Rupees, before GST.

export interface WhatsAppCharge {
  /** utility, marketing, authentication or service (plain text, no approved template). */
  waCategory: string;
  costInr: number;
  /** True once Meta has said so; until then the cost is our estimate. */
  costConfirmed: boolean;
}

const rateFor = (category: string): number =>
  category === 'marketing' || category === 'marketing_lite' ? env.WHATSAPP_RATE_MARKETING_INR : env.WHATSAPP_RATE_UTILITY_INR;

/** Plain text only reaches parents who wrote in the last 24 hours, and the first 1,000 of those a month are free. */
export function estimateCharge(type: NotificationType, sentAsTemplate: boolean): WhatsAppCharge {
  if (!sentAsTemplate) return { waCategory: 'service', costInr: 0, costConfirmed: false };
  const waCategory = WHATSAPP_TEMPLATE_CATALOG.find((t) => t.notificationType === type)?.category.toLowerCase() ?? 'utility';
  return { waCategory, costInr: rateFor(waCategory), costConfirmed: false };
}

export interface MetaPricing { billable?: boolean; type?: string; category?: string }

/** Meta's word on one message. `type` is 'regular' when it is charged; `billable` is the older way of saying it. */
export function chargeFromMeta(pricing: MetaPricing | undefined): WhatsAppCharge | null {
  if (!pricing?.category) return null;
  const waCategory = pricing.category.toLowerCase();
  const charged = pricing.type ? pricing.type === 'regular' : pricing.billable !== false;
  return { waCategory, costInr: charged ? rateFor(waCategory) : 0, costConfirmed: true };
}
