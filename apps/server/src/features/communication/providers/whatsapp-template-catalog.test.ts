import { describe, expect, it } from 'vitest';
import { WHATSAPP_TEMPLATE_CATALOG } from './whatsapp-template-catalog';
import { META_TEMPLATE_MAP } from './meta-template-map';
import { NOTIFICATION_TYPES } from '../notification-types';
import { templateBodyParams } from './template-params';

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

describe('templateBodyParams', () => {
  it('derives class_section and never sends an empty parameter', () => {
    expect(templateBodyParams(['student_name', 'class_section', 'date'], { student_name: 'Aarav', class: '10', section: 'A' }))
      .toEqual([{ type: 'text', text: 'Aarav' }, { type: 'text', text: '10 - A' }, { type: 'text', text: '-' }]);
  });
});
