import { IFeeRecord } from './fee.model';
import { IFeePayment } from './fee.payment.model';
import { IStudent } from '../students/student.model';
import { ISchoolSettings } from '../school-settings/school-settings.model';
import { resolveSchoolBrand } from '../receipts-center/receipt-branding';
import { createKit, drawReceipt, finish, MARGIN, CONTENT_W } from '../receipts-center/pdf-kit';
import { feeReceiptDoc } from '../receipts-center/receipt-docs';

/**
 * Renders the official fee receipt as a PDF buffer, in-memory only — nothing
 * is written to disk. Regenerated on demand every time it's needed (WhatsApp
 * send, retry, or the accountant's "Download Receipt" button) rather than
 * stored, so there's no file-storage/signed-URL surface to secure at all.
 *
 * The layout and the school's name / logo / address come from the shared
 * receipts-center kit, so this receipt, the "other payment" receipts, vouchers
 * and the bulk date-range submission pack are all the same standard format,
 * branded from each school's own settings.
 */
export async function generateReceiptPdf(
  record: IFeeRecord,
  payment: IFeePayment,
  student: IStudent,
  settings: ISchoolSettings,
): Promise<Buffer> {
  const kit = createKit({ title: `Fee Receipt ${payment.receiptNumber ?? ''}`.trim() }, resolveSchoolBrand(settings));
  drawReceipt(kit, feeReceiptDoc(record, payment, student, 'Parent Copy'), MARGIN, 44, CONTENT_W);
  return finish(kit.doc);
}
