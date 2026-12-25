import type { NotificationType } from '../notification-types';

/**
 * Every WhatsApp template SchoolOS uses, in the exact shape Meta's
 * message_templates API expects. Business-initiated WhatsApp messages (parents
 * who haven't messaged the school in the last 24 h) are only delivered when
 * sent as a Meta-approved template — plain text is dropped — so each parent
 * notification type needs one of these.
 *
 * Workflow:
 *  1. Submit: `npx tsx scripts/submit-whatsapp-templates.ts <WABA_ID>` (see
 *     that script) — Meta reviews each, usually within minutes to 24 h.
 *  2. Once Meta shows a template as APPROVED, set `live: true` here.
 *     META_TEMPLATE_MAP then sends that notification type as this template.
 *     Until then the type keeps sending as plain text, exactly as before.
 *
 * Rules Meta enforces (a template breaking them is rejected):
 *  - name: lowercase a-z, 0-9 and _ only, unique per language.
 *  - body may not start or end with a variable, and variables need text
 *    between them; {{n}} are numbered from 1 in order.
 *  - an example value is required for every variable.
 *  - UTILITY = transactional updates about the student; greetings are MARKETING.
 *    The admission follow-up goes to a family not yet at the school, so it is
 *    filed as MARKETING on purpose.
 *
 * The school name is fixed text (not a variable), matching the already
 * approved fee_payment_receipt template.
 */
export interface WhatsAppTemplateDef {
  name: string;
  notificationType: NotificationType;
  category: 'UTILITY' | 'MARKETING';
  language: 'en';
  body: string;
  /** templateData keys feeding {{1}}, {{2}}, … in order. */
  paramKeys: string[];
  /** One sample value per paramKey — required by Meta for review. */
  example: string[];
  /** Approved by Meta and safe to send as a template. */
  live: boolean;
  /** Approved template's header is a document (the fee receipt PDF). */
  hasDocumentHeader?: boolean;
}

const SCHOOL = 'Florence Nightingale Inter College (FNIC), Triveni Nagar';

export const WHATSAPP_TEMPLATE_CATALOG: WhatsAppTemplateDef[] = [
  // ── Already approved and in use ───────────────────────────────────────────
  // Name, language and parameter order match what is live in Meta. The body
  // text is an approximation for reference — Meta holds the real wording, and
  // the submit script never re-submits live templates.
  {
    name: 'student_absent_alert',
    notificationType: 'ATTENDANCE_ABSENT',
    category: 'UTILITY', language: 'en', live: true,
    body: 'Dear Parent, your child {{1}} of Class {{2}} was marked absent on {{3}}. If this is unexpected, please contact the school.',
    paramKeys: ['student_name', 'class_section', 'date'],
    example: ['Aarav Sharma', '10 - A', '2026-12-15'],
  },
  {
    name: 'fee_payment_receipt',
    notificationType: 'FEE_PAYMENT_RECEIPT',
    category: 'UTILITY', language: 'en', live: true, hasDocumentHeader: true,
    body: 'Dear Parent, the fee payment for {{1}} has been received. Amount: ₹{{2}}. Receipt No: {{3}}. Date: {{4}}. The receipt is attached.',
    paramKeys: ['student_name', 'amount', 'receipt_number', 'payment_date'],
    example: ['Aarav Sharma', '4500', 'RCPT-2026-0142', '2026-12-15'],
  },

  // ── New — submit to Meta, then flip `live` once approved ─────────────────
  {
    name: 'fnic_fee_reminder',
    notificationType: 'FEE_REMINDER',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, this is a reminder that school fees of ₹{{1}} for {{2}} are pending. The due date is {{3}}. Please pay at the school office. If you have already paid, please ignore this message.\n\n– ${SCHOOL}`,
    paramKeys: ['amount', 'student_name', 'due_date'],
    example: ['4,500', 'Aarav Sharma', '20 Dec 2026'],
  },
  {
    name: 'fnic_fee_overdue',
    notificationType: 'FEE_DEFAULTER',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, the fee for {{1}} (Class {{2}}) of ₹{{3}} was due on {{4}} and is still unpaid. Please clear it at the earliest or contact the accounts office.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'amount', 'due_date'],
    example: ['Aarav Sharma', '10 - A', '4500', '10 Dec 2026'],
  },
  {
    name: 'fnic_ptm_reminder',
    notificationType: 'PTM_REMINDER',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, a Parent-Teacher Meeting for {{1}} (Class {{2}}) is scheduled on {{3}}. Please attend to discuss your child's progress.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'date'],
    example: ['Aarav Sharma', '10 - A', 'Saturday, 20 Dec 2026, 10:00 AM'],
  },
  {
    name: 'fnic_exam_schedule',
    notificationType: 'EXAM_REMINDER',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, the examination for {{1}} (Class {{2}}) begins on {{3}}. Please make sure your child is prepared and reaches school on time.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'date'],
    example: ['Aarav Sharma', '10 - A', '5 Jan 2027'],
  },
  {
    name: 'fnic_homework_update',
    notificationType: 'HOMEWORK',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, new homework has been given to {{1}} (Class {{2}}) and is due on {{3}}. Please check that it is completed on time.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'date'],
    example: ['Aarav Sharma', '10 - A', '17 Dec 2026'],
  },
  {
    name: 'fnic_holiday_notice',
    notificationType: 'HOLIDAY_ANNOUNCEMENT',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, this is a school closure notice. The school will remain closed on {{1}} on account of {{2}}. Classes will resume on {{3}}.\n\n– ${SCHOOL}`,
    paramKeys: ['date', 'occasion', 'resume_date'],
    example: ['25 Dec 2026', 'Christmas', '26 Dec 2026'],
  },
  {
    name: 'fnic_admission_followup',
    notificationType: 'ADMISSION_FOLLOWUP',
    category: 'MARKETING', language: 'en', live: false,
    body: `Dear Parent, this is an update on the admission enquiry you submitted for {{1}} on {{2}}. Your enquiry has been received and is being processed. For any questions about this enquiry, please contact the school office during working hours.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'enquiry_date'],
    example: ['Aarav Sharma', '18 Dec 2026'],
  },
  {
    name: 'fnic_emergency_alert',
    notificationType: 'EMERGENCY_ALERT',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, this is an urgent safety or school-closure alert about your child {{1}} (Class {{2}}).\n\nDetails: {{3}}\n\nPlease follow these instructions and contact the school office if you need help.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'message'],
    example: ['Aarav Sharma', '10 - A', 'The school will close at 11:00 AM today due to heavy rain. Please arrange early pickup.'],
  },
  {
    name: 'fnic_general_notice',
    notificationType: 'GENERAL_BROADCAST',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, this is a school notice about your child {{1}}, who is enrolled in Class {{2}}.\n\nNotice details: {{3}}\n\nFor any questions about this notice, please contact the school office during working hours.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'message'],
    example: ['Aarav Sharma', '10 - A', 'Winter uniform is compulsory from Monday, 22 Dec 2026.'],
  },
  {
    name: 'fnic_student_late',
    notificationType: 'STUDENT_LATE',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, {{1}} (Class {{2}}) reached school late today at {{3}}. Please help your child arrive before the morning assembly.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'time'],
    example: ['Aarav Sharma', '10 - A', '8:25 AM'],
  },
  {
    name: 'fnic_half_day_pickup',
    notificationType: 'HALF_DAY_LEAVE',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, {{1}} (Class {{2}}) was sent home early today at {{3}}. Reason: {{4}}. Please contact the class teacher if you need more details.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section', 'time', 'reason'],
    example: ['Aarav Sharma', '10 - A', '11:30 AM', 'Unwell, picked up by father'],
  },
  {
    name: 'fnic_report_card_ready',
    notificationType: 'REPORT_CARD_READY',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, the {{1}} report card of {{2}} (Class {{3}}) is now available. You can view it in the school's parent app or collect it from the class teacher.\n\n– ${SCHOOL}`,
    paramKeys: ['term', 'student_name', 'class_section'],
    example: ['Half-Yearly', 'Aarav Sharma', '10 - A'],
  },
  {
    name: 'fnic_transport_delay',
    notificationType: 'TRANSPORT_DELAY',
    category: 'UTILITY', language: 'en', live: false,
    body: `Dear Parent, school bus {{1}} is running about {{2}} minutes late today. We are sorry for the inconvenience. You can check the bus location in the school's parent app when available.\n\n– ${SCHOOL}`,
    paramKeys: ['route', 'minutes'],
    example: ['Route 3 (Rajajipuram)', '15'],
  },
  {
    name: 'fnic_birthday_wishes',
    notificationType: 'BIRTHDAY',
    category: 'MARKETING', language: 'en', live: false,
    body: `Dear Parent, the whole school wishes {{1}} of Class {{2}} a very happy birthday! May the year ahead be full of learning and joy.\n\n– ${SCHOOL}`,
    paramKeys: ['student_name', 'class_section'],
    example: ['Aarav Sharma', '10 - A'],
  },
];
