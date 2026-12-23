import { describe, it, expect } from 'vitest';
import { planBroadcast, describeTopics } from './parent-broadcast';
import { whatsappTemplateFor } from '../communication/providers/meta-template-map';
import { callOutcome } from './call-report';
import { feeReminderDueToday } from '../communication/fee-reminder-auto.job';

describe('planBroadcast', () => {
  it('sends the unedited absent topic as the approved absent template', () => {
    const p = planBroadcast('absent', 'absent_today', true);
    expect(p.path).toBe('absent_alert');
    expect(p.delivery).toBe('template');
    expect(p.templateName).toBe('student_absent_alert');
  });

  it('sends edited absent text as typed text, not as the absent alert', () => {
    const p = planBroadcast('absent', 'absent_today', false);
    expect(p.path).toBe('typed_text');
    expect(p.notificationType).toBe('GENERAL_BROADCAST');
  });

  it('uses the topic engine only for the audience the topic was written for', () => {
    expect(planBroadcast('absent', 'all_parents', true).path).toBe('typed_text');
    expect(planBroadcast('fees_due', 'fee_defaulters', true).path).toBe('fee_reminder');
    expect(planBroadcast('fees_due', 'class_parents', true).path).toBe('typed_text');
  });

  it('says plainly when a message can only go as plain text', () => {
    const p = planBroadcast('custom', 'all_parents', false);
    expect(p.delivery).toBe('text');
    expect(p.note).toMatch(/24 hours/);
  });

  it('describes every topic', () => {
    expect(describeTopics().map((t) => t.topic)).toEqual(['absent', 'fees_due', 'weather_holiday', 'custom']);
  });
});

describe('whatsappTemplateFor', () => {
  it('uses the approved template when nothing was typed', () => {
    expect(whatsappTemplateFor('ATTENDANCE_ABSENT')?.templateName).toBe('student_absent_alert');
  });
  it('never puts typed text into a fixed-wording template', () => {
    expect(whatsappTemplateFor('ATTENDANCE_ABSENT', 'hello')).toBeUndefined();
    expect(whatsappTemplateFor('FEE_PAYMENT_RECEIPT', 'hello')).toBeUndefined();
  });
});

describe('callOutcome', () => {
  it('never shows a test call as answered', () => {
    expect(callOutcome('COMPLETED', 'mock')).toBe('test');
  });
  it('treats a completed call nobody picked up as not reached', () => {
    expect(callOutcome('COMPLETED', 'vapi', 'customer-did-not-answer')).toBe('not_reached');
    expect(callOutcome('COMPLETED', 'vapi', 'voicemail')).toBe('not_reached');
  });
  it('reads answered, failed, waiting and unknown results', () => {
    expect(callOutcome('COMPLETED', 'vapi', 'customer-ended-call')).toBe('answered');
    expect(callOutcome('FAILED', 'vapi')).toBe('not_reached');
    expect(callOutcome('PENDING', 'vapi')).toBe('pending');
    expect(callOutcome('COMPLETED', 'vapi', undefined, 'unknown')).toBe('pending');
    expect(callOutcome('COMPLETED', 'vapi', undefined, 'busy')).toBe('not_reached');
    expect(callOutcome('FAILED', 'vapi', undefined, 'answered')).toBe('answered');
  });
});

describe('feeReminderDueToday', () => {
  it('sends only when switched on, on the chosen day', () => {
    expect(feeReminderDueToday({ feeReminderAutoNotify: false, feeReminderDayOfMonth: 5 }, 5)).toBe(false);
    expect(feeReminderDueToday({ feeReminderAutoNotify: true, feeReminderDayOfMonth: 5 }, 5)).toBe(true);
    expect(feeReminderDueToday({ feeReminderAutoNotify: true, feeReminderDayOfMonth: 10 }, 5)).toBe(false);
    expect(feeReminderDueToday({ feeReminderAutoNotify: true }, 5)).toBe(true);
    expect(feeReminderDueToday(undefined, 5)).toBe(false);
  });
});
