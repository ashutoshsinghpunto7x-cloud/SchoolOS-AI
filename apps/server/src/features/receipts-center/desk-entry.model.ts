import mongoose, { Document, Schema } from 'mongoose';
import type { PaymentMode } from '../fees/fee.model';

/**
 * Front-desk money entries that are NOT student fee payments:
 *  - `voucher`       — "Create Invoice": a payout / payment voucher (petty cash, vendor bill, …)
 *  - `other_receipt` — "Accept Other Payment": money received for rent, swimming, clubs, …
 * Persisted (they used to live only in browser state) so every one gets a
 * sequential number, a printable PDF, and shows up in date-range reports.
 */
export type DeskEntryKind = 'voucher' | 'other_receipt';

export const DESK_ENTRY_KINDS: DeskEntryKind[] = ['voucher', 'other_receipt'];
export const DESK_PAYMENT_MODES: PaymentMode[] = ['cash', 'upi', 'online', 'bank_transfer', 'cheque', 'card'];

export interface IDeskEntry extends Document {
  schoolId: string;
  kind: DeskEntryKind;
  /** VCH-2627-00001 / ORC-2627-00001 */
  entryNumber: string;
  /** Payee (voucher) or payer (other receipt). */
  party: string;
  /** Purpose / particulars (voucher) or category (other receipt). */
  category: string;
  remarks?: string;
  amount: number;
  paymentMode: PaymentMode;
  referenceNumber?: string;
  entryDate: Date;
  recordedById: string;
  recordedByName: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const deskEntrySchema = new Schema<IDeskEntry>(
  {
    schoolId:        { type: String, required: true },
    kind:            { type: String, enum: DESK_ENTRY_KINDS, required: true },
    entryNumber:     { type: String, required: true, trim: true },
    party:           { type: String, required: true, trim: true, maxlength: 200 },
    category:        { type: String, required: true, trim: true, maxlength: 200 },
    remarks:         { type: String, trim: true, maxlength: 500 },
    amount:          { type: Number, required: true, min: 0.01 },
    paymentMode:     { type: String, enum: DESK_PAYMENT_MODES, required: true },
    referenceNumber: { type: String, trim: true, maxlength: 100 },
    entryDate:       { type: Date, required: true },
    recordedById:    { type: String, required: true },
    recordedByName:  { type: String, required: true },
    isDeleted:       { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

deskEntrySchema.index({ schoolId: 1, entryNumber: 1 }, { unique: true });
deskEntrySchema.index({ schoolId: 1, isDeleted: 1, kind: 1, entryDate: -1 });

export const DeskEntry = mongoose.model<IDeskEntry>('DeskEntry', deskEntrySchema);
