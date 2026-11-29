import { z } from 'zod';
import { DeskEntry, IDeskEntry, DESK_ENTRY_KINDS, DESK_PAYMENT_MODES } from './desk-entry.model';
import { nextSequence } from '../../lib/counter.model';
import { AuthContext } from '../../lib/auth-context';
import { NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { auditService } from '../audit/audit.service';
import { schoolSettingsService } from '../school-settings/school-settings.service';
import { resolveSchoolBrand } from './receipt-branding';
import { loadPeriodData, parsePeriod, summarize, PeriodRow } from './period-data';
import { buildPackPdf } from './report-pdf';
import { createKit, drawReceipt, finish, modeLabel, MARGIN, CONTENT_W } from './pdf-kit';
import { deskEntryDoc } from './receipt-docs';

const createEntrySchema = z.object({
  kind: z.enum(DESK_ENTRY_KINDS as [string, ...string[]]),
  party: z.string().trim().min(1, 'Name is required').max(200),
  category: z.string().trim().min(1, 'Purpose / category is required').max(200),
  remarks: z.string().trim().max(500).optional(),
  amount: z.number().positive('Amount must be greater than zero').max(100_000_000),
  paymentMode: z.enum(DESK_PAYMENT_MODES as [string, ...string[]]),
  referenceNumber: z.string().trim().max(100).optional(),
  /** YYYY-MM-DD; defaults to today (IST). Future dates are not allowed. */
  entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const listEntriesSchema = z.object({
  kind: z.enum(DESK_ENTRY_KINDS as [string, ...string[]]).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

const todayIst = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Indian financial-year tag, e.g. 1 Dec 2026 → "2627". */
function financialYearTag(d: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric' }).formatToParts(d);
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const m = Number(parts.find((p) => p.type === 'month')?.value); // 1..12
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(-2)}${String(start + 1).slice(-2)}`;
}

const slug = (s: string): string => s.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'School';

export type SummaryRow = {
  kind: PeriodRow['kind']; id: string; number: string; date: string; party: string; detail: string; mode: string; modeLabel: string; amount: number;
};

export const receiptsCenterService = {
  // ── Front-desk entries (Create Invoice / Accept Other Payment) ──────────────

  async createEntry(rawInput: unknown, ctx: AuthContext): Promise<IDeskEntry> {
    const input = createEntrySchema.parse(rawInput);

    const dateStr = input.entryDate ?? todayIst();
    if (dateStr > todayIst()) throw new ValidationError('Entry date cannot be in the future');
    // Anchor to the real moment for today's entries (keeps the time), noon IST for back-dated ones.
    const entryDate = dateStr === todayIst() ? new Date() : new Date(`${dateStr}T12:00:00+05:30`);

    const prefix = input.kind === 'voucher' ? 'VCH' : 'ORC';
    const seq = await nextSequence(`deskEntry:${input.kind}:${ctx.schoolId}`);
    const entryNumber = `${prefix}-${financialYearTag(entryDate)}-${String(seq).padStart(5, '0')}`;

    const entry = await DeskEntry.create({
      schoolId: ctx.schoolId,
      kind: input.kind,
      entryNumber,
      party: input.party,
      category: input.category,
      remarks: input.remarks || undefined,
      amount: Math.round(input.amount * 100) / 100,
      paymentMode: input.paymentMode,
      referenceNumber: input.referenceNumber || undefined,
      entryDate,
      recordedById: ctx.userId,
      recordedByName: ctx.displayName,
    });

    auditService.log({
      userId: ctx.userId, userDisplayName: ctx.displayName,
      action: input.kind === 'voucher' ? 'desk_entry.voucher_created' : 'desk_entry.other_receipt_created',
      resource: 'desk_entry', resourceId: String(entry._id),
      details: { entryNumber, amount: entry.amount, paymentMode: entry.paymentMode },
      ip: ctx.ip, schoolId: ctx.schoolId,
    });

    return entry;
  },

  async listEntries(rawQuery: unknown, ctx: AuthContext): Promise<IDeskEntry[]> {
    const q = listEntriesSchema.parse(rawQuery);
    const filter: Record<string, unknown> = { schoolId: ctx.schoolId, isDeleted: false };
    if (q.kind) filter.kind = q.kind;

    // Default window: today (IST) — what the desk's "Today's entries" list shows.
    const from = q.from ?? todayIst();
    const to = q.to ?? todayIst();
    const period = parsePeriod({ from, to });
    filter.entryDate = { $gte: period.start, $lte: period.end };

    return DeskEntry.find(filter).sort({ entryDate: -1, createdAt: -1 }).limit(q.limit).lean<IDeskEntry[]>();
  },

  async getEntryReceiptPdf(entryId: string, ctx: AuthContext): Promise<{ buffer: Buffer; filename: string }> {
    const entry = await DeskEntry.findOne({ _id: entryId, schoolId: ctx.schoolId, isDeleted: false }).lean<IDeskEntry>();
    if (!entry) throw new NotFoundError('Entry');

    const settings = await schoolSettingsService.getSettings(ctx.schoolId);
    const kit = createKit({ title: `${entry.entryNumber}` }, resolveSchoolBrand(settings));
    drawReceipt(kit, deskEntryDoc(entry, entry.kind === 'voucher' ? 'Original' : 'Payer Copy'), MARGIN, 44, CONTENT_W);
    return { buffer: await finish(kit.doc), filename: `${entry.entryNumber}.pdf` };
  },

  // ── Period summary + bulk submission pack ───────────────────────────────────

  async getSummary(rawQuery: unknown, ctx: AuthContext) {
    const period = parsePeriod(rawQuery);
    const data = await loadPeriodData(ctx.schoolId, period);
    const summary = summarize(data, modeLabel);

    const rows: SummaryRow[] = [...data.fees, ...data.other, ...data.vouchers]
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map((r) => ({
        kind: r.kind, id: r.id, number: r.number, date: new Date(r.date).toISOString(), party: r.party, detail: r.detail,
        mode: r.mode, modeLabel: modeLabel(r.mode), amount: r.amount,
      }));

    return { from: period.from, to: period.to, ...summary, rows };
  },

  async getPackPdf(
    rawQuery: unknown,
    ctx: AuthContext,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const q = z.object({ parts: z.enum(['both', 'report', 'receipts']).default('both') }).parse(rawQuery);
    const period = parsePeriod(rawQuery);
    const data = await loadPeriodData(ctx.schoolId, period);

    const total = data.fees.length + data.other.length + data.vouchers.length;
    if (total === 0) throw new ValidationError('No receipts found in this date range');

    const settings = await schoolSettingsService.getSettings(ctx.schoolId);
    const brand = resolveSchoolBrand(settings);
    const { buffer } = await buildPackPdf(
      brand,
      data,
      { report: q.parts !== 'receipts', receipts: q.parts !== 'report' },
      { preparedBy: ctx.displayName, generatedAt: new Date() },
    );

    const kind = q.parts === 'report' ? 'Report' : q.parts === 'receipts' ? 'Receipts' : 'Submission';
    return { buffer, filename: `${slug(brand.shortName)}-Collection-${kind}-${period.from}-to-${period.to}.pdf` };
  },
};
