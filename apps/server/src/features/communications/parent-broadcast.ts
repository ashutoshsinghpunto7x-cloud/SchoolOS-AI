import { NotificationType } from '../communication/notification-types';
import { whatsappTemplateFor } from '../communication/providers/meta-template-map';

/** The quick topics on the "Message or Call Parents" card. */
export const BROADCAST_TOPICS = ['absent', 'fees_due', 'weather_holiday', 'custom'] as const;
export type BroadcastTopic = (typeof BROADCAST_TOPICS)[number];

export type BroadcastAudience = 'all_parents' | 'class_parents' | 'absent_today' | 'fee_defaulters' | 'specific_student';

/** The notification type each topic sends as, which picks its WhatsApp template. */
export const TOPIC_NOTIFICATION_TYPE: Record<BroadcastTopic, NotificationType> = {
  absent: 'ATTENDANCE_ABSENT',
  fees_due: 'FEE_REMINDER',
  weather_holiday: 'EMERGENCY_ALERT',
  custom: 'GENERAL_BROADCAST',
};

/** The audience a topic's ready-made message is written for. */
const TOPIC_AUDIENCE: Partial<Record<BroadcastTopic, BroadcastAudience>> = {
  absent: 'absent_today',
  fees_due: 'fee_defaulters',
};

export type BroadcastPath =
  /** The attendance engine: per-child absent alert, never twice to one parent a day. */
  | 'absent_alert'
  /** The fee engine: per-child amount and due date. */
  | 'fee_reminder'
  /** The same typed text to every parent. */
  | 'typed_text';

export interface BroadcastPlan {
  path: BroadcastPath;
  notificationType: NotificationType;
  /** 'template' reaches every parent; 'text' only parents who wrote to the school in the last 24 hours. */
  delivery: 'template' | 'text';
  templateName?: string;
  /** One line for the person sending, about how the message will go out. */
  note: string;
}

/**
 * How a broadcast goes out. A topic whose ready-made message was kept, sent
 * to the audience it was written for, goes through that topic's own engine,
 * so each parent gets their own child's details (and, for the absent alert,
 * the approved template). Edited text, or another audience, goes as typed:
 * inside an approved template when the type has one that carries free text,
 * otherwise as plain text. Pure, so the rules can be tested on their own.
 */
export function planBroadcast(topic: BroadcastTopic, audience: BroadcastAudience, useTemplate: boolean): BroadcastPlan {
  const own = useTemplate && TOPIC_AUDIENCE[topic] === audience;
  if (own && topic === 'absent') {
    const t = whatsappTemplateFor('ATTENDANCE_ABSENT');
    return {
      path: 'absent_alert',
      notificationType: 'ATTENDANCE_ABSENT',
      delivery: t ? 'template' : 'text',
      templateName: t?.templateName,
      note: t
        ? `Sent as the approved "${t.templateName}" template with each child's name, class and date. Parents already told today are skipped.`
        : "Sent with each child's name, class and date. Parents already told today are skipped.",
    };
  }
  if (own && topic === 'fees_due') {
    const t = whatsappTemplateFor('FEE_REMINDER');
    return {
      path: 'fee_reminder',
      notificationType: 'FEE_REMINDER',
      delivery: t ? 'template' : 'text',
      templateName: t?.templateName,
      note: t
        ? `Sent as the approved "${t.templateName}" template with each child's amount due and due date.`
        : "Sent with each child's amount due and due date. The fee reminder template is not approved by Meta yet, so it only reaches parents who messaged the school in the last 24 hours.",
    };
  }
  const notificationType = TOPIC_NOTIFICATION_TYPE[topic === 'weather_holiday' ? 'weather_holiday' : 'custom'];
  const t = whatsappTemplateFor(notificationType, 'typed');
  return {
    path: 'typed_text',
    notificationType,
    delivery: t ? 'template' : 'text',
    templateName: t?.templateName,
    note: t
      ? `Your text is sent inside the approved "${t.templateName}" template, so it reaches every parent.`
      : 'Your text is sent as a plain WhatsApp message. Until a notice template is approved by Meta, it only reaches parents who messaged the school in the last 24 hours.',
  };
}

/** What each topic would do with its ready-made message, for the card to show before sending. */
export function describeTopics(): Array<{ topic: BroadcastTopic } & BroadcastPlan> {
  return BROADCAST_TOPICS.map((topic) => ({
    topic,
    ...planBroadcast(topic, TOPIC_AUDIENCE[topic] ?? 'all_parents', true),
  }));
}
