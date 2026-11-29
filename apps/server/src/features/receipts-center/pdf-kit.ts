import PDFDocument from 'pdfkit';
import { NOTO_SANS_REGULAR_BASE64 } from '../../assets/noto-sans-regular';
import { NOTO_SANS_BOLD_BASE64 } from '../../assets/noto-sans-bold';
import { SchoolBrand } from './receipt-branding';
import { amountInWords } from './amount-in-words';

// Shared drawing kit for every receipt, voucher and report PDF the app issues,
// so they all carry the same school identity and look. Pages are A4 with a
// zero PDFKit margin — layout is done by hand, so PDFKit never auto-inserts a
// page when text lands near the bottom edge.

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
export const MARGIN = 40;
export const CONTENT_W = PAGE_W - MARGIN * 2;

export const C = {
  accent: '#1B2A4E',
  accentSoft: '#EEF1F8',
  ink: '#111827',
  body: '#374151',
  muted: '#6B7280',
  faint: '#9CA3AF',
  line: '#E5E7EB',
  rowAlt: '#F9FAFB',
  green: '#047857',
  greenSoft: '#ECFDF5',
  amber: '#B45309',
  red: '#B91C1C',
};

const REGULAR_BUF = Buffer.from(NOTO_SANS_REGULAR_BASE64, 'base64');
const BOLD_BUF = Buffer.from(NOTO_SANS_BOLD_BASE64, 'base64');

export const F = { regular: 'Sans', bold: 'Sans-Bold' } as const;

export type Doc = InstanceType<typeof PDFDocument>;

export interface Kit {
  doc: Doc;
  brand: SchoolBrand;
  /** Embedded once per document (PDFKit reuses the object across every page). */
  logo?: unknown;
  seal?: unknown;
}

export const fmtMoney = (n: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);

export const fmtDate = (d: Date | string): string =>
  new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export const fmtDateTime = (d: Date): string =>
  `${fmtDate(d)}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })}`;

export const PAYMENT_MODE_LABELS: Record<string, string> = {
  cash: 'Cash',
  upi: 'UPI',
  sse_upi: 'SSE UPI',
  online: 'Online',
  sse_online: 'SSE Online',
  challan: 'Challan',
  cheque: 'Cheque',
  bank_transfer: 'Bank Transfer',
  demand_draft: 'Demand Draft',
  card: 'Card',
};
export const modeLabel = (m: string): string => PAYMENT_MODE_LABELS[m] ?? m;

export function createKit(info: { title: string; subject?: string }, brand: SchoolBrand): Kit {
  // PDFKit calls .valueOf() on every info entry while building the file ID, so an
  // undefined value (e.g. no subject on a fee receipt) throws — only pass what's set.
  const meta: Record<string, string> = { Title: info.title, Author: brand.name, Creator: 'SchoolOS' };
  if (info.subject) meta.Subject = info.subject;
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: meta });
  doc.registerFont(F.regular, REGULAR_BUF);
  doc.registerFont(F.bold, BOLD_BUF);

  const kit: Kit = { doc, brand };
  if (brand.logo) {
    try { kit.logo = (doc as unknown as { openImage(b: Buffer): unknown }).openImage(brand.logo); } catch { kit.logo = undefined; }
  }
  if (brand.seal) {
    try { kit.seal = (doc as unknown as { openImage(b: Buffer): unknown }).openImage(brand.seal); } catch { kit.seal = undefined; }
  }
  return kit;
}

/** Collects the finished document into a Buffer. Call after drawing, it ends the doc. */
export function finish(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

// ── Text helpers ──────────────────────────────────────────────────────────────

/** Truncates `text` with an ellipsis so it fits `width` at the doc's current font/size. */
export function fit(doc: Doc, text: string, width: number): string {
  const s = (text ?? '').toString().replace(/\s+/g, ' ').trim();
  if (doc.widthOfString(s) <= width) return s;
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (doc.widthOfString(`${s.slice(0, mid)}…`) <= width) lo = mid; else hi = mid - 1;
  }
  return `${s.slice(0, lo)}…`;
}

export interface TextOpts {
  size?: number;
  bold?: boolean;
  color?: string;
  align?: 'left' | 'center' | 'right';
}

/** Single-line, never-wraps, never-adds-a-page text at an absolute position, truncated to `width`. */
export function put(doc: Doc, text: string, x: number, y: number, width: number, o: TextOpts = {}): void {
  doc.font(o.bold ? F.bold : F.regular).fontSize(o.size ?? 9).fillColor(o.color ?? C.ink);
  doc.text(fit(doc, text, width), x, y, { width, align: o.align ?? 'left', lineBreak: false });
}

/** Wrapped text block; returns its height. Capped at `maxLines` lines. */
export function block(doc: Doc, text: string, x: number, y: number, width: number, o: TextOpts & { maxLines?: number; lineGap?: number } = {}): number {
  doc.font(o.bold ? F.bold : F.regular).fontSize(o.size ?? 9).fillColor(o.color ?? C.ink);
  const lineH = doc.currentLineHeight(true) + (o.lineGap ?? 1);
  const maxH = (o.maxLines ?? 3) * lineH;
  const h = Math.min(doc.heightOfString(text, { width, lineGap: o.lineGap ?? 1 }), maxH);
  doc.text(text, x, y, { width, height: maxH, align: o.align ?? 'left', ellipsis: true, lineGap: o.lineGap ?? 1 });
  return h;
}

// ── School letterhead (used by the report cover and every receipt) ───────────

function drawLogo(kit: Kit, cx: number, cy: number, r: number): void {
  const { doc, brand } = kit;
  doc.save();
  doc.circle(cx, cy, r).clip();
  if (kit.logo) {
    // fillOpacity-free: logo painted into a white disc so transparent PNGs don't bleed the page.
    doc.circle(cx, cy, r).fill('#FFFFFF');
    doc.image(kit.logo as never, cx - r, cy - r, { width: r * 2, height: r * 2 });
  } else {
    doc.circle(cx, cy, r).fill(C.accent);
    const initial = (brand.shortName || brand.name).trim().charAt(0).toUpperCase() || 'S';
    doc.font(F.bold).fontSize(r * 1.1).fillColor('#FFFFFF');
    doc.text(initial, cx - r, cy - r * 0.62, { width: r * 2, align: 'center', lineBreak: false });
  }
  doc.restore();
  doc.circle(cx, cy, r).lineWidth(0.8).strokeColor(C.line).stroke();
}

function contactLine(brand: SchoolBrand): string {
  return [brand.phone && `Ph: ${brand.phone}`, brand.email, brand.website].filter(Boolean).join('  |  ');
}

// ── The standard receipt / voucher card ──────────────────────────────────────

export interface ReceiptDoc {
  /** "FEE RECEIPT" · "PAYMENT RECEIPT" · "PAYMENT VOUCHER" */
  title: string;
  /** "Parent Copy" · "Office Copy" … */
  copyLabel: string;
  numberLabel: string;
  number: string;
  date: Date;
  /** Extra cells in the grey meta strip (after number + date). Max 3. */
  strip: [string, string][];
  /** Key/value details, laid out in two columns. */
  parties: [string, string][];
  lines: { description: string; amount: number }[];
  totalLabel: string;
  total: number;
  /** Small coloured note under the total (e.g. outstanding balance). */
  note?: string;
  noteColor?: string;
  /** "Received by: <name>" style caption shown above the left signature line. */
  preparedBy: string;
  leftSign: string;
  rightSign: string;
}

export const RECEIPT_H = 372;

/** Draws one receipt card with its top-left corner at (x, y), `w` wide, RECEIPT_H tall. */
export function drawReceipt(kit: Kit, d: ReceiptDoc, x: number, y: number, w: number): void {
  const { doc, brand } = kit;
  const h = RECEIPT_H;
  const pad = 16;
  const innerX = x + pad;
  const innerW = w - pad * 2;

  // Card + accent bar
  doc.roundedRect(x, y, w, h, 6).lineWidth(0.8).strokeColor('#D1D5DB').stroke();
  doc.save();
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, w, 5).fill(C.accent);
  doc.restore();

  // ── Letterhead ────────────────────────────────────────────────────────────
  const headTop = y + 17;
  drawLogo(kit, innerX + 23, headTop + 23, 23);
  const nameX = innerX + 58;
  const rightW = 150;
  const nameW = innerW - 58 - rightW - 8;
  let ny = headTop;
  doc.font(F.bold).fontSize(13.5);
  const nameH = block(doc, brand.name, nameX, ny, nameW, { size: 13.5, bold: true, color: C.ink, maxLines: 2 });
  ny += nameH + 2;
  if (brand.address) ny += block(doc, brand.address, nameX, ny, nameW, { size: 7.5, color: C.muted, maxLines: 2 }) + 1;
  const contact = contactLine(brand);
  if (contact) put(doc, contact, nameX, ny, nameW, { size: 7, color: C.muted });

  put(doc, d.title, x + w - pad - rightW, headTop + 2, rightW, { size: 13, bold: true, color: C.accent, align: 'right' });
  put(doc, d.copyLabel.toUpperCase(), x + w - pad - rightW, headTop + 20, rightW, { size: 7, bold: true, color: C.faint, align: 'right' });

  const ruleY = headTop + 56;
  doc.moveTo(innerX, ruleY).lineTo(innerX + innerW, ruleY).lineWidth(0.8).strokeColor(C.line).stroke();

  // ── Meta strip ────────────────────────────────────────────────────────────
  const stripY = ruleY + 9;
  const stripH = 32;
  doc.roundedRect(innerX, stripY, innerW, stripH, 4).fill(C.rowAlt);
  const cells: [string, string][] = [[d.numberLabel, d.number], ['Date', fmtDate(d.date)], ...d.strip.slice(0, 3)];
  // The document number is the longest value — give it a wider cell than the rest.
  const weights = cells.map((_, i) => (i === 0 ? 1.7 : 1));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  let cellX = innerX;
  cells.forEach(([label, value], i) => {
    const cellW = (innerW * weights[i]) / weightSum;
    put(doc, label.toUpperCase(), cellX + 10, stripY + 6, cellW - 14, { size: 6.5, bold: true, color: C.faint });
    put(doc, value || '—', cellX + 10, stripY + 16, cellW - 14, { size: 9.5, bold: true, color: C.ink });
    cellX += cellW;
  });

  // ── Parties / details (two columns) ──────────────────────────────────────
  let rowY = stripY + stripH + 12;
  const colW = (innerW - 16) / 2;
  const labelW = 74;
  d.parties.forEach(([label, value], i) => {
    const col = i % 2;
    const cx = innerX + col * (colW + 16);
    put(doc, label, cx, rowY, labelW, { size: 8, color: C.muted });
    put(doc, value || '—', cx + labelW, rowY, colW - labelW, { size: 9, bold: true, color: C.ink });
    if (col === 1 || i === d.parties.length - 1) rowY += 15;
  });

  // ── Items table ──────────────────────────────────────────────────────────
  let ty = rowY + 6;
  doc.rect(innerX, ty, innerW, 18).fill(C.accentSoft);
  put(doc, '#', innerX + 8, ty + 5.5, 20, { size: 7.5, bold: true, color: C.accent });
  put(doc, 'DESCRIPTION', innerX + 30, ty + 5.5, innerW - 140, { size: 7.5, bold: true, color: C.accent });
  put(doc, 'AMOUNT (₹)', innerX + innerW - 110, ty + 5.5, 102, { size: 7.5, bold: true, color: C.accent, align: 'right' });
  ty += 18;
  const maxLines = 5;
  d.lines.slice(0, maxLines).forEach((li, i) => {
    put(doc, String(i + 1), innerX + 8, ty + 5, 20, { size: 8.5, color: C.muted });
    put(doc, li.description, innerX + 30, ty + 5, innerW - 140, { size: 9, color: C.body });
    put(doc, fmtMoney(li.amount), innerX + innerW - 110, ty + 5, 102, { size: 9, color: C.body, align: 'right' });
    ty += 17;
    doc.moveTo(innerX, ty).lineTo(innerX + innerW, ty).lineWidth(0.4).strokeColor(C.line).stroke();
  });
  if (d.lines.length > maxLines) {
    put(doc, `+ ${d.lines.length - maxLines} more item(s)`, innerX + 30, ty + 4, innerW - 140, { size: 8, color: C.muted });
    ty += 15;
  }

  // Total bar
  doc.rect(innerX, ty, innerW, 25).fill(C.accent);
  put(doc, d.totalLabel.toUpperCase(), innerX + 10, ty + 8.5, innerW - 150, { size: 8.5, bold: true, color: '#FFFFFF' });
  put(doc, fmtMoney(d.total), innerX + innerW - 140, ty + 6, 130, { size: 12.5, bold: true, color: '#FFFFFF', align: 'right' });
  ty += 25;

  // Amount in words
  const wordsH = block(doc, `Amount in words: ${amountInWords(d.total)}`, innerX, ty + 7, innerW, { size: 8, color: C.body, maxLines: 2 });
  ty += 7 + wordsH;

  if (d.note) {
    put(doc, d.note, innerX, ty + 3, innerW, { size: 8, bold: true, color: d.noteColor ?? C.amber });
  }

  // ── Signatures + seal ─────────────────────────────────────────────────────
  const sigLineY = y + h - 44;
  const sigW = 150;
  put(doc, d.preparedBy, innerX, sigLineY - 16, sigW + 40, { size: 8, color: C.muted });
  doc.moveTo(innerX, sigLineY).lineTo(innerX + sigW, sigLineY).lineWidth(0.9).strokeColor('#1F2937').stroke();
  put(doc, d.leftSign, innerX, sigLineY + 4, sigW, { size: 7.5, color: C.faint });

  doc.moveTo(innerX + innerW - sigW, sigLineY).lineTo(innerX + innerW, sigLineY).lineWidth(0.9).strokeColor('#1F2937').stroke();
  put(doc, d.rightSign, innerX + innerW - sigW, sigLineY + 4, sigW, { size: 7.5, color: C.faint, align: 'right' });

  // Seal: the school's own seal image if configured, else a dashed placeholder for the rubber stamp.
  const sx = x + w / 2;
  const sy = sigLineY - 8;
  if (kit.seal) {
    doc.image(kit.seal as never, sx - 24, sy - 24, { fit: [48, 48], align: 'center', valign: 'center' });
  } else {
    doc.save();
    doc.dash(2, { space: 2 }).lineWidth(0.7).strokeColor('#CBD5E1').circle(sx, sy, 22).stroke();
    doc.undash();
    doc.restore();
    put(doc, 'SEAL', sx - 22, sy - 3.5, 44, { size: 6.5, bold: true, color: '#CBD5E1', align: 'center' });
  }

  // Footer line
  doc.moveTo(innerX, y + h - 22).lineTo(innerX + innerW, y + h - 22).lineWidth(0.4).strokeColor(C.line).stroke();
  put(doc, 'This is a computer-generated document and is valid without a physical signature.', innerX, y + h - 15, innerW, { size: 6.5, color: C.faint, align: 'center' });
}

// ── Page chrome ───────────────────────────────────────────────────────────────

/** Stamps "School · Generated … · Page x of y" on every page. Call once, just before finish(). */
export function stampFooters(kit: Kit, generatedAt: Date, label?: string): void {
  const { doc, brand } = kit;
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const fy = PAGE_H - 24;
    doc.moveTo(MARGIN, fy - 5).lineTo(PAGE_W - MARGIN, fy - 5).lineWidth(0.4).strokeColor(C.line).stroke();
    put(doc, `${brand.name}${label ? `  ·  ${label}` : ''}  ·  Generated ${fmtDateTime(generatedAt)}`, MARGIN, fy, CONTENT_W - 80, { size: 7, color: C.faint });
    put(doc, `Page ${i + 1} of ${range.count}`, PAGE_W - MARGIN - 80, fy, 80, { size: 7, color: C.faint, align: 'right' });
  }
}
