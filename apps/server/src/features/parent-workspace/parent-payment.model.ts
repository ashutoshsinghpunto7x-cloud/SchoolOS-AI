import mongoose, { Document, Schema } from 'mongoose';
import type { PaymentShare } from './parent-text.util';

/** One "Pay ₹…" attempt by a parent, kept so a payment whose app closed half-way
 *  is still found and entered in the fee ledger. */
export interface IParentPaymentOrder extends Document {
  schoolId: string;
  userId: string;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  amount: number;
  shares: PaymentShare[];
  /** `needs_review`: the money came in but could not be fully matched to a fee. */
  status: 'created' | 'paid' | 'needs_review';
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IParentPaymentOrder>(
  {
    schoolId:         { type: String, required: true },
    userId:           { type: String, required: true },
    gatewayOrderId:   { type: String, required: true },
    gatewayPaymentId: { type: String },
    amount:           { type: Number, required: true, min: 1 },
    shares: [{
      _id: false,
      feeRecordId: { type: String, required: true },
      studentId:   { type: String, required: true },
      amount:      { type: Number, required: true, min: 0.01 },
    }],
    status:           { type: String, enum: ['created', 'paid', 'needs_review'], default: 'created' },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ gatewayOrderId: 1 }, { unique: true });
schema.index({ schoolId: 1, userId: 1, status: 1, createdAt: -1 });

export const ParentPaymentOrder = mongoose.model<IParentPaymentOrder>('ParentPaymentOrder', schema);
