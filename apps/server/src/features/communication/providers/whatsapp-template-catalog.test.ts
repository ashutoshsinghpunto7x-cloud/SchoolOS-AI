import { describe, expect, it } from 'vitest';
import { WHATSAPP_TEMPLATE_CATALOG } from './whatsapp-template-catalog';
import { META_TEMPLATE_MAP, whatsappTemplateFor } from './meta-template-map';
import { NOTIFICATION_TYPES } from '../notification-types';
import { templateBodyParams } from './template-params';
import { formatFeeAmount, formatFeeDate } from '../fee-format';

// Meta's template rules — a template breaking any of these is rejected at submission.
describe('WhatsApp template catalog', () => {
  it('has 16 templates (2 approved + 14 new) with unique, valid names', () => {
    const names = WHATSAPP_TEMPLATE_CATALOG.map((t) => t.name);
    expect(names).toHaveLength(16);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z0-9_]{1,512}$/);
  });

  it('maps each notification type at most once, to a real type', () => {
    const types = WHATSAPP_TEMPLATE_CATALOG.map((t) => t.notificationType);
    expect(new Set(types).size).toBe(types.length);
    for (const t of types) expect(NOTIFICATION_TYPES[t]).toBeDefined();
  });

  for (const t of WHATSAPP_TEMPLATE_CATALOG) {
    describe(t.name, () => {
      const vars = [...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));

      it('numbers variables 1..n in order, one example and key each', () => {
        expect(vars).toEqual(vars.map((_, i) => i + 1));
        expect(t.paramKeys).toHaveLength(vars.length);
        expect(t.example).toHaveLength(vars.length);
        for (const e of t.example) expect(e.trim().length).toBeGreaterThan(0);
      });

      it('does not start or end with a variable, nor put two side by side', () => {
        expect(t.body.trim()).not.toMatch(/^\{\{/);
        expect(t.body.trim()).not.toMatch(/\}\}$/);
        expect(t.body).not.toMatch(/\}\}\s*\{\{/);
      });

      it('stays within the body length limit', () => {
        expect(t.body.length).toBeLessThanOrEqual(1024);
      });
    });
  }

  it('only sends approved templates; pending ones stay plain text', () => {
    expect(META_TEMPLATE_MAP.ATTENDANCE_ABSENT?.templateName).toBe('student_absent_alert');
    expect(META_TEMPLATE_MAP.FEE_PAYMENT_RECEIPT).toMatchObject({ templateName: 'fee_payment_receipt', hasDocumentHeader: true });
    expect(META_TEMPLATE_MAP.ATTENDANCE_ABSENT?.paramKeys).toEqual(['student_name', 'class_section', 'date']);
    expect(META_TEMPLATE_MAP.FEE_REMINDER).toBeUndefined();
  });
});

describe('typed notices', () => {
  const notice = WHATSAPP_TEMPLATE_CATALOG.find((t) => t.name === 'fnic_general_notice')!;

  it('names the child, and falls back to plain text for someone with no child', () => {
    META_TEMPLATE_MAP.GENERAL_BROADCAST = { templateName: notice.name, languageCode: 'en', paramKeys: notice.paramKeys };
    try {
      const parent = { student_name: 'Aarav', class: '10', section: 'A', message: 'Hi' };
      expect(whatsappTemplateFor('GENERAL_BROADCAST', 'Hi', parent)?.templateName).toBe(notice.name);
      expect(templateBodyParams(notice.paramKeys, parent).map((p) => p.text)).toEqual(['Aarav', '10 - A', 'Hi']);
      expect(whatsappTemplateFor('GENERAL_BROADCAST', 'Hi', { message: 'Hi' })).toBeUndefined();
    } finally {
      delete META_TEMPLATE_MAP.GENERAL_BROADCAST;
    }
  });
});

describe('fee reminder formatting', () => {
  it('writes amounts and dates the way parents read them', () => {
    expect(formatFeeAmount(4500)).toBe('4,500');
    expect(formatFeeAmount(125000.5)).toBe('1,25,000.50');
    expect(formatFeeDate('2026-12-19T18:30:00.000Z')).toBe('20 Dec 2026'); // midnight IST
  });
});

describe('templateBodyParams', () => {
  it('flattens line breaks, tabs and long gaps, which Meta rejects', () => {
    const [p] = templateBodyParams(['message'], { message: 'Dear all,\r\n\r\nSchool is closed\ton      Monday\n- Bring books.\nThank you\n' });
    expect(p.text).toBe('Dear all, School is closed on Monday. - Bring books. Thank you');
  });


  it('derives class_section and never sends an empty parameter', () => {
    expect(templateBodyParams(['student_name', 'class_section', 'date'], { student_name: 'Aarav', class: '10', section: 'A' }))
      .toEqual([{ type: 'text', text: 'Aarav' }, { type: 'text', text: '10 - A' }, { type: 'text', text: '-' }]);
  });
});
