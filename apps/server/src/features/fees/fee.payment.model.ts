import mongoose, { Document, Schema } from 'mongoose';
import type { PaymentMode } from './fee.model';

// ── Document Interface ────────────────────────────────────────────────────────

export interface IFeePayment extends Document {
  feeRecordId: string;
  studentId: string;
  schoolId: string;

  amount: number;
  paymentDate: Date;
  paymentMode: PaymentMode;
  referenceNumber?: string;
  remarks?: string;

  recordedById: string;
  recordedByName: string;

  // Future: auto-generated receipt / gateway integration
  receiptNumber?: string;
  /** Shared bill number across all months paid together in one multi-month collection. */
  batchId?: string;
  /** Client-supplied key to make a payment submission safe to retry — a resend
   *  of the same key returns the original payment instead of creating a second one. */
  idempotencyKey?: string;
  /** When the printed receipt was handed over (accountant home, "Receipts to give"). */
  receiptGivenAt?: Date;
  metadata?: Record<string, unknown>;

  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: string;

  createdAt: Date;
  updatedAt: Date;
}

// ── Schema ────────────────────────────────────────────────────────────────────

const PAYMENT_MODES: PaymentMode[] = [
  'cash', 'upi', 'sse_upi', 'online', 'sse_online', 'challan', 'cheque', 'bank_transfer', 'demand_draft', 'card',
];

const feePaymentSchema = new Schema<IFeePayment>(
  {
    feeRecordId:    { type: String, required: true },
    studentId:      { type: String, required: true },
    schoolId:       { type: String, required: true },

    amount:         { type: Number, required: true, min: 0.01 },
    paymentDate:    { type: Date, required: true },
    paymentMode:    { type: String, enum: PAYMENT_MODES, required: true },
    referenceNumber:{ type: String, trim: true },
    remarks:        { type: String, trim: true, maxlength: 500 },

    recordedById:   { type: String, required: true },
    recordedByName: { type: String, required: true },

    receiptNumber:  { type: String, trim: true },
    batchId:        { type: String, trim: true },
    idempotencyKey: { type: String, trim: true },
    receiptGivenAt: { type: Date },
    metadata:       { type: Schema.Types.Mixed },

    isDeleted:      { type: Boolean, default: false },
    deletedAt:      { type: Date },
    deletedBy:      { type: String },
  },
  { timestamps: true, versionKey: false }
);

feePaymentSchema.index({ feeRecordId: 1, isDeleted: 1, createdAt: -1 });
feePaymentSchema.index({ schoolId: 1, studentId: 1, isDeleted: 1, createdAt: -1 });
feePaymentSchema.index({ schoolId: 1, isDeleted: 1, paymentDate: -1 });
feePaymentSchema.index({ schoolId: 1, receiptNumber: 1 }, { unique: true, sparse: true });
feePaymentSchema.index({ schoolId: 1, batchId: 1 });
feePaymentSchema.index({ schoolId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });

export const FeePayment = mongoose.model<IFeePayment>('FeePayment', feePaymentSchema);
