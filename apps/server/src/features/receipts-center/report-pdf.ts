import {
  Kit, C, F, PAGE_W, PAGE_H, MARGIN, CONTENT_W, RECEIPT_H,
  put, block, fmtMoney, fmtDate, modeLabel, drawReceipt, createKit, finish, stampFooters,
} from './pdf-kit';
import { SchoolBrand } from './receipt-branding';
import { PeriodData, PeriodRow, PeriodSummary, Bucket, summarize } from './period-data';
import { feeReceiptDoc, deskEntryDoc } from './receipt-docs';
import { amountInWords } from './amount-in-words';

const BOTTOM = PAGE_H - 52;

interface Cursor { y: number }

interface Col { header: string; width: number; align?: 'left' | 'right' | 'center' }

// ── Page + section scaffolding ───────────────────────────────────────────────

function newPage(kit: Kit, cur: Cursor, runningTitle: string): void {
  kit.doc.addPage();
  put(kit.doc, kit.brand.name, MARGIN, 22, CONTENT_W / 2, { size: 8, bold: true, color: C.muted });
  put(kit.doc, runningTitle, PAGE_W / 2, 22, CONTENT_W / 2, { size: 8, color: C.faint, align: 'right' });
  kit.doc.moveTo(MARGIN, 34).lineTo(PAGE_W - MARGIN, 34).lineWidth(0.4).strokeColor(C.line).stroke();
  cur.y = 48;
}

function sectionTitle(kit: Kit, cur: Cursor, title: string, sub?: string): void {
  const { doc } = kit;
  doc.rect(MARGIN, cur.y, 3, 14).fill(C.accent);
  put(doc, title, MARGIN + 9, cur.y + 1, CONTENT_W - 9, { size: 11, bold: true, color: C.accent });
  cur.y += 20;
  if (sub) {
    put(doc, sub, MARGIN, cur.y - 2, CONTENT_W, { size: 8, color: C.muted });
    cur.y += 12;
  }
}

/**
 * Draws a table, repeating its header row on every page it spills onto.
 * `total` (optional) renders as a bold, shaded closing row.
 */
function table(kit: Kit, cur: Cursor, runningTitle: string, cols: Col[], rows: string[][], total?: string[]): void {
  const { doc } = kit;
  const rowH = 16;
  const x0 = MARGIN;

  const header = (): void => {
    doc.rect(x0, cur.y, CONTENT_W, 18).fill(C.accent);
    let cx = x0;
    for (const col of cols) {
      put(doc, col.header.toUpperCase(), cx + 5, cur.y + 5.5, col.width - 10, { size: 7, bold: true, color: '#FFFFFF', align: col.align });
      cx += col.width;
    }
    cur.y += 18;
  };

  const drawRow = (cells: string[], opts: { shade?: boolean; bold?: boolean; fill?: string }): void => {
    if (opts.fill) doc.rect(x0, cur.y, CONTENT_W, rowH + 2).fill(opts.fill);
    else if (opts.shade) doc.rect(x0, cur.y, CONTENT_W, rowH).fill(C.rowAlt);
    let cx = x0;
    cols.forEach((col, i) => {
      put(doc, cells[i] ?? '', cx + 5, cur.y + 4.5, col.width - 10, { size: 7.5, bold: opts.bold, color: C.body, align: col.align });
      cx += col.width;
    });
    cur.y += opts.fill ? rowH + 2 : rowH;
  };

  if (cur.y + 18 + rowH * 2 > BOTTOM) newPage(kit, cur, runningTitle);
  header();
  rows.forEach((cells, i) => {
    if (cur.y + rowH > BOTTOM) {
      newPage(kit, cur, runningTitle);
      header();
    }
    drawRow(cells, { shade: i % 2 === 1 });
  });
  if (total) {
    if (cur.y + rowH + 2 > BOTTOM) {
      newPage(kit, cur, runningTitle);
      header();
    }
    doc.moveTo(x0, cur.y).lineTo(x0 + CONTENT_W, cur.y).lineWidth(0.8).strokeColor(C.accent).stroke();
    drawRow(total, { bold: true, fill: C.accentSoft });
  }
  cur.y += 12;
}

const money = (n: number): string => fmtMoney(n);
const pct = (n: number, of: number): string => (of > 0 ? `${((n / of) * 100).toFixed(1)}%` : '—');

function bucketTable(kit: Kit, cur: Cursor, title: string, runningTitle: string, firstHeader: string, buckets: Bucket[], emptyText: string): void {
  sectionTitle(kit, cur, title);
  if (!buckets.length) {
    put(kit.doc, emptyText, MARGIN + 4, cur.y, CONTENT_W, { size: 8.5, color: C.faint });
    cur.y += 24;
    return;
  }
  const totalAmt = buckets.reduce((s, b) => s + b.amount, 0);
  const totalCnt = buckets.reduce((s, b) => s + b.count, 0);
  table(kit, cur, runningTitle,
    [
      { header: firstHeader, width: CONTENT_W - 270 },
      { header: 'Receipts', width: 70, align: 'right' },
      { header: 'Amount', width: 110, align: 'right' },
      { header: 'Share', width: 90, align: 'right' },
    ],
    buckets.map((b) => [b.label, String(b.count), money(b.amount), pct(b.amount, totalAmt)]),
    ['Total', String(totalCnt), money(totalAmt), '100%'],
  );
}

// ── Cover: letterhead, title, KPIs ───────────────────────────────────────────

function letterhead(kit: Kit, cur: Cursor): void {
  const { doc, brand } = kit;
  const cx = MARGIN + 28;
  const cy = 62;
  doc.save();
  doc.circle(cx, cy, 28).clip();
  if (kit.logo) {
    doc.circle(cx, cy, 28).fill('#FFFFFF');
    doc.image(kit.logo as never, cx - 28, cy - 28, { width: 56, height: 56 });
  } else {
    doc.circle(cx, cy, 28).fill(C.accent);
    doc.font(F.bold).fontSize(28).fillColor('#FFFFFF')
      .text((brand.shortName || brand.name).charAt(0).toUpperCase(), cx - 28, cy - 17, { width: 56, align: 'center', lineBreak: false });
  }
  doc.restore();
  doc.circle(cx, cy, 28).lineWidth(0.8).strokeColor(C.line).stroke();

  const tx = MARGIN + 70;
  const tw = CONTENT_W - 70;
  let y = 40;
  y += block(doc, brand.name, tx, y, tw, { size: 17, bold: true, color: C.ink, maxLines: 2 }) + 3;
  if (brand.address) y += block(doc, brand.address, tx, y, tw, { size: 8.5, color: C.muted, maxLines: 2 }) + 1;
  const contact = [brand.phone && `Ph: ${brand.phone}`, brand.email, brand.website].filter(Boolean).join('  |  ');
  if (contact) put(doc, contact, tx, y, tw, { size: 8, color: C.muted });

  const ruleY = Math.max(y + 16, 104);
  doc.moveTo(MARGIN, ruleY).lineTo(PAGE_W - MARGIN, ruleY).lineWidth(1.6).strokeColor(C.accent).stroke();
  doc.moveTo(MARGIN, ruleY + 3).lineTo(PAGE_W - MARGIN, ruleY + 3).lineWidth(0.4).strokeColor(C.accent).stroke();
  cur.y = ruleY + 18;
}

function kpiCard(kit: Kit, x: number, y: number, w: number, label: string, value: string, sub: string, o: { dark?: boolean } = {}): void {
  const { doc } = kit;
  const h = 62;
  if (o.dark) doc.roundedRect(x, y, w, h, 5).fill(C.accent);
  else doc.roundedRect(x, y, w, h, 5).lineWidth(0.7).strokeColor(C.line).fillAndStroke('#FFFFFF', C.line);
  put(doc, label.toUpperCase(), x + 10, y + 9, w - 20, { size: 6.5, bold: true, color: o.dark ? '#C7D2FE' : C.faint });
  put(doc, value, x + 10, y + 23, w - 20, { size: 14, bold: true, color: o.dark ? '#FFFFFF' : C.ink });
  put(doc, sub, x + 10, y + 45, w - 20, { size: 7.5, color: o.dark ? '#C7D2FE' : C.muted });
}

// ── The report ───────────────────────────────────────────────────────────────

export interface ReportMeta {
  preparedBy: string;
  generatedAt: Date;
}

const RUNNING = 'Collection & Receipts Report';

export function drawReport(kit: Kit, data: PeriodData, meta: ReportMeta): PeriodSummary {
  const { doc } = kit;
  const s = summarize(data, modeLabel);
  const cur: Cursor = { y: 0 };

  letterhead(kit, cur);

  put(doc, 'COLLECTION & RECEIPTS REPORT', MARGIN, cur.y, CONTENT_W, { size: 15, bold: true, color: C.accent });
  cur.y += 22;
  const periodLabel = data.period.from === data.period.to
    ? fmtDate(data.period.start)
    : `${fmtDate(data.period.start)}  to  ${fmtDate(data.period.end)}`;
  put(doc, `Period: ${periodLabel}`, MARGIN, cur.y, CONTENT_W, { size: 9.5, bold: true, color: C.body });
  cur.y += 14;
  put(doc, `Prepared by ${meta.preparedBy}  ·  Generated on ${fmtDate(meta.generatedAt)}`, MARGIN, cur.y, CONTENT_W, { size: 8.5, color: C.muted });
  cur.y += 22;

  // KPI row
  const gap = 8;
  const kw = (CONTENT_W - gap * 3) / 4;
  kpiCard(kit, MARGIN, cur.y, kw, 'Total income', money(s.totals.totalIncome), `${s.counts.receipts} receipts`, { dark: true });
  kpiCard(kit, MARGIN + (kw + gap), cur.y, kw, 'Fee collection', money(s.totals.feeCollected), `${s.counts.fee} fee receipts`);
  kpiCard(kit, MARGIN + (kw + gap) * 2, cur.y, kw, 'Other receipts', money(s.totals.otherReceived), `${s.counts.other} non-fee receipts`);
  kpiCard(kit, MARGIN + (kw + gap) * 3, cur.y, kw, 'Payouts (vouchers)', money(s.totals.vouchersPaid), `${s.counts.voucher} vouchers`);
  cur.y += 62 + 10;

  // Net bar
  doc.roundedRect(MARGIN, cur.y, CONTENT_W, 24, 4).fill(s.totals.net >= 0 ? C.greenSoft : '#FEF2F2');
  put(doc, 'NET POSITION  (Total income − Payouts)', MARGIN + 12, cur.y + 8, CONTENT_W - 170, { size: 8, bold: true, color: s.totals.net >= 0 ? C.green : C.red });
  put(doc, money(s.totals.net), MARGIN + CONTENT_W - 160, cur.y + 6, 148, { size: 11.5, bold: true, color: s.totals.net >= 0 ? C.green : C.red, align: 'right' });
  cur.y += 24 + 18;

  // Breakdowns
  bucketTable(kit, cur, 'Collection by payment mode', RUNNING, 'Payment mode', s.byMode, 'No receipts in this period.');

  sectionTitle(kit, cur, 'Day-wise summary');
  if (s.byDay.length) {
    const totals = s.byDay.reduce((a, d) => ({
      receipts: a.receipts + d.receipts, cash: a.cash + d.cash, digital: a.digital + d.digital, income: a.income + d.income, vouchers: a.vouchers + d.vouchers,
    }), { receipts: 0, cash: 0, digital: 0, income: 0, vouchers: 0 });
    table(kit, cur, RUNNING,
      [
        { header: 'Date', width: 95 },
        { header: 'Receipts', width: 55, align: 'right' },
        { header: 'Cash', width: 90, align: 'right' },
        { header: 'Online / Bank', width: 95, align: 'right' },
        { header: 'Total income', width: 95, align: 'right' },
        { header: 'Payouts', width: CONTENT_W - 430, align: 'right' },
      ],
      s.byDay.map((d) => [fmtDate(`${d.day}T12:00:00+05:30`), String(d.receipts), money(d.cash), money(d.digital), money(d.income), money(d.vouchers)]),
      ['Total', String(totals.receipts), money(totals.cash), money(totals.digital), money(totals.income), money(totals.vouchers)],
    );
  } else {
    put(doc, 'No activity in this period.', MARGIN + 4, cur.y, CONTENT_W, { size: 8.5, color: C.faint });
    cur.y += 24;
  }

  if (s.byClass.length) bucketTable(kit, cur, 'Fee collection by class', RUNNING, 'Class - Section', s.byClass, '');
  if (s.byFeeHead.length) bucketTable(kit, cur, 'Fee collection by fee head', RUNNING, 'Fee head', s.byFeeHead, '');
  if (s.byCategory.length) bucketTable(kit, cur, 'Other receipts by category', RUNNING, 'Category', s.byCategory, '');
  if (s.byPurpose.length) bucketTable(kit, cur, 'Payouts by purpose', RUNNING, 'Purpose', s.byPurpose, '');

  // Ledgers
  const ledger = (title: string, rows: PeriodRow[], partyHeader: string, detailHeader: string): void => {
    if (!rows.length) return;
    newPage(kit, cur, RUNNING);
    sectionTitle(kit, cur, title, `${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}, in date order`);
    const withClass = rows.some((r) => r.className);
    const cols: Col[] = withClass
      ? [
          { header: 'No.', width: 90 }, { header: 'Date', width: 60 }, { header: partyHeader, width: 96 }, { header: 'Class', width: 34 },
          { header: detailHeader, width: 94 }, { header: 'Mode', width: 66 }, { header: 'Amount', width: CONTENT_W - 440, align: 'right' },
        ]
      : [
          { header: 'No.', width: 90 }, { header: 'Date', width: 60 }, { header: partyHeader, width: 108 },
          { header: detailHeader, width: 108 }, { header: 'Mode', width: 66 }, { header: 'Amount', width: CONTENT_W - 432, align: 'right' },
        ];
    const body = rows.map((r) => withClass
      ? [r.number, fmtDate(r.date), r.party, r.className ?? '', r.detail, modeLabel(r.mode), money(r.amount)]
      : [r.number, fmtDate(r.date), r.party, r.detail, modeLabel(r.mode), money(r.amount)]);
    const totalRow = withClass
      ? ['Total', '', '', '', '', '', money(rows.reduce((a, r) => a + r.amount, 0))]
      : ['Total', '', '', '', '', money(rows.reduce((a, r) => a + r.amount, 0))];
    table(kit, cur, RUNNING, cols, body, totalRow);
  };
  ledger('Detailed ledger — Fee receipts', data.fees, 'Student', 'Particulars');
  ledger('Detailed ledger — Other receipts', data.other, 'Received from', 'Category');
  ledger('Detailed ledger — Payment vouchers', data.vouchers, 'Paid to', 'Purpose');

  // Certification block
  const need = 190;
  if (cur.y + need > BOTTOM) newPage(kit, cur, RUNNING);
  sectionTitle(kit, cur, 'Certification');
  const stmt = `This is to certify that the ${s.counts.receipts} receipt${s.counts.receipts === 1 ? '' : 's'} in this report, issued between ${fmtDate(data.period.start)} and ${fmtDate(data.period.end)}, total ${money(s.totals.totalIncome)} (${amountInWords(s.totals.totalIncome)})` +
    (s.counts.voucher ? `, against payouts of ${money(s.totals.vouchersPaid)} across ${s.counts.voucher} voucher${s.counts.voucher === 1 ? '' : 's'}.` : '.');
  cur.y += block(doc, stmt, MARGIN, cur.y, CONTENT_W, { size: 8.5, color: C.body, maxLines: 4, lineGap: 2 }) + 40;

  const sigW = (CONTENT_W - 40) / 3;
  const sigs: [string, string][] = [
    ['Prepared by', meta.preparedBy],
    ['Verified by', 'Accounts Head'],
    ['Approved by', kit.brand.principalName ? `Principal — ${kit.brand.principalName}` : 'Principal'],
  ];
  sigs.forEach(([role, name], i) => {
    const sx = MARGIN + i * (sigW + 20);
    doc.moveTo(sx, cur.y).lineTo(sx + sigW, cur.y).lineWidth(0.9).strokeColor('#1F2937').stroke();
    put(doc, role, sx, cur.y + 5, sigW, { size: 8.5, bold: true, color: C.body });
    put(doc, name, sx, cur.y + 17, sigW, { size: 7.5, color: C.muted });
    put(doc, 'Date: ____ / ____ / ________', sx, cur.y + 31, sigW, { size: 7.5, color: C.faint });
  });
  cur.y += 60;

  return s;
}

// ── Receipts annexure: two cards per A4 page ─────────────────────────────────

function annexure(kit: Kit, title: string, rows: PeriodRow[], state: { fresh: boolean }): void {
  if (!rows.length) return;
  const { doc } = kit;
  const gapY = 26;
  const top = 36;
  rows.forEach((row, i) => {
    const slot = i % 2;
    if (slot === 0) {
      // PDFKit's built-in first page is still blank when the pack has no report — use it rather than leaving it empty.
      if (state.fresh) state.fresh = false; else doc.addPage();
      if (i === 0) doc.outline.addItem(title);
      put(doc, `${title}  ·  ${i + 1}–${Math.min(i + 2, rows.length)} of ${rows.length}`, MARGIN, 22, CONTENT_W, { size: 7.5, bold: true, color: C.faint });
    }
    const y = top + slot * (RECEIPT_H + gapY);
    if (slot === 1) {
      const cutY = top + RECEIPT_H + gapY / 2;
      doc.save();
      doc.dash(4, { space: 3 }).lineWidth(0.6).strokeColor('#9CA3AF').moveTo(MARGIN, cutY).lineTo(PAGE_W - MARGIN, cutY).stroke();
      doc.undash();
      doc.restore();
    }
    const rdoc = row.fee
      ? feeReceiptDoc(row.fee.record, row.fee.payment, row.fee.student, 'Office Copy')
      : deskEntryDoc(row.desk!, 'Office Copy');
    drawReceipt(kit, rdoc, MARGIN, y, CONTENT_W);
  });
}

// ── Public builders ──────────────────────────────────────────────────────────

export type PackParts = { report: boolean; receipts: boolean };

export async function buildPackPdf(brand: SchoolBrand, data: PeriodData, parts: PackParts, meta: ReportMeta): Promise<{ buffer: Buffer; summary: PeriodSummary }> {
  const kit = createKit({ title: `Collection submission ${data.period.from} to ${data.period.to}`, subject: 'Collection report and receipts' }, brand);
  const { doc } = kit;

  // PDFKit starts with page 1 already added.
  let summary: PeriodSummary;
  if (parts.report) {
    doc.outline.addItem('Summary report');
    summary = drawReport(kit, data, meta);
  } else {
    summary = summarize(data, modeLabel);
  }

  if (parts.receipts) {
    const state = { fresh: !parts.report };
    annexure(kit, 'Fee receipts', data.fees, state);
    annexure(kit, 'Other receipts', data.other, state);
    annexure(kit, 'Payment vouchers', data.vouchers, state);
  }

  stampFooters(kit, meta.generatedAt, `${data.period.from} to ${data.period.to}`);
  return { buffer: await finish(doc), summary };
}
