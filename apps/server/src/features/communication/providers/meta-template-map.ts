import { NotificationType } from '../notification-types';
import { WHATSAPP_TEMPLATE_CATALOG } from './whatsapp-template-catalog';

export interface MetaTemplateConfig {
  /** Exact template name as registered in Meta Business Manager. */
  templateName: string;
  /** Must exactly match the language the template was approved in (e.g. 'en_US', 'en'). */
  languageCode: string;
  /** Keys read from the recipient's rendered placeholder data, in the exact
   *  order the approved template's {{1}}, {{2}}, {{3}}... expect. */
  paramKeys: string[];
  /** True when the approved template's header is a document attachment (e.g.
   *  the fee receipt PDF) — communication-core.ts uploads the caller's
   *  attachment to Meta and adds a `header` component referencing it. */
  hasDocumentHeader?: boolean;
}

/** Maps a NotificationType to a Meta-approved template. Only types listed
 *  here send via Meta's `template` message type, which works outside the 24h
 *  customer-service window — every other type (and any ad-hoc overrideBody
 *  send) still sends as plain text via sendText, which Meta only delivers
 *  within 24h of the parent's last inbound message.
 *
 *  FEE_PAYMENT_RECEIPT's `templateName` here is only the fallback default —
 *  communication-core.ts overrides it per-school from
 *  communicationSettings.feeReceiptWhatsappTemplate (see school-settings). */
export const META_TEMPLATE_MAP: Partial<Record<NotificationType, MetaTemplateConfig>> = {
  // Every Meta-approved template in the catalog (live: true). Not-yet-approved
  // ones stay out, so their notification type keeps sending as plain text.
  ...Object.fromEntries(
    WHATSAPP_TEMPLATE_CATALOG.filter((t) => t.live).map((t) => [t.notificationType, {
      templateName: t.name,
      languageCode: t.language,
      paramKeys: t.paramKeys,
      ...(t.hasDocumentHeader ? { hasDocumentHeader: true } : {}),
    } satisfies MetaTemplateConfig]),
  ),
  // Placeholder only — the Mock Test Engine's WhatsApp delivery is a log-only
  // stub for now (see ../mock-test-whatsapp.stub.ts) and never reads this
  // entry. Registered here ahead of time so wiring the real send later is a
  // one-line swap once Meta approves this template.
  // TODO(whatsapp-template-approval): confirm the real approved template name/params match this once submitted to Meta.
  MOCK_TEST_LINK: {
    templateName: 'mock_test_link',
    languageCode: 'en',
    paramKeys: ['student_name', 'test_title', 'test_link'],
  },
};

/**
 * Which approved template, if any, a WhatsApp send goes out as.
 *  - No typed text: the type's approved template, filled from the recipient's data.
 *  - Typed text: only a template that carries the text itself as a `message`
 *    parameter (e.g. the general notice), since the wording of any other
 *    approved template is fixed. Otherwise it goes as plain text, which Meta
 *    only delivers to parents who messaged the school in the last 24 hours.
 *  - Typed text to someone with no child on record (a teacher): plain text,
 *    since the notice templates name the parent's child.
 */
export function whatsappTemplateFor(
  notificationType: NotificationType,
  customText?: string,
  recipientData?: Record<string, string | number | undefined>,
): MetaTemplateConfig | undefined {
  const t = META_TEMPLATE_MAP[notificationType];
  if (!t) return undefined;
  if (!customText) return t;
  if (recipientData && t.paramKeys.includes('student_name') && !recipientData.student_name) return undefined;
  return t.paramKeys.includes('message') && !t.hasDocumentHeader ? t : undefined;
}
