import mongoose, { Document, Schema } from 'mongoose';

// Teacher → front desk print hand-off. A teacher "sends" a saved worksheet or
// generated question paper; the front desk sees it in a print inbox, prints
// it, and marks it done — so teachers don't queue up at the front desk (or
// the head's office) asking for printouts.
//
// The request only REFERENCES the document (kind + refId) and snapshots a
// little display metadata. The document itself is always read live, so edits
// a teacher makes before the front desk prints are reflected in the printout.

export type PrintRequestKind = 'worksheet' | 'paper';
export type PrintRequestStatus = 'pending' | 'printed' | 'cancelled';

export interface IPrintRequest extends Document {
  schoolId: string;
  kind: PrintRequestKind;
  refId: string;
  title: string;
  className: string;
  subject: string;
  copies: number;
  note?: string;
  status: PrintRequestStatus;
  requestedById: string;
  requestedByName: string;
  printedById?: string;
  printedByName?: string;
  printedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const printRequestSchema = new Schema<IPrintRequest>(
  {
    schoolId:        { type: String, required: true, index: true },
    kind:            { type: String, enum: ['worksheet', 'paper'], required: true },
    refId:           { type: String, required: true },
    title:           { type: String, required: true, trim: true, maxlength: 300 },
    className:       { type: String, default: '', trim: true },
    subject:         { type: String, default: '', trim: true },
    copies:          { type: Number, required: true, default: 1, min: 1, max: 500 },
    note:            { type: String, trim: true, maxlength: 500 },
    status:          { type: String, enum: ['pending', 'printed', 'cancelled'], required: true, default: 'pending' },
    requestedById:   { type: String, required: true },
    requestedByName: { type: String, required: true },
    printedById:     { type: String },
    printedByName:   { type: String },
    printedAt:       { type: Date },
  },
  { timestamps: true, versionKey: false },
);

printRequestSchema.index({ schoolId: 1, status: 1, createdAt: -1 });
printRequestSchema.index({ schoolId: 1, requestedById: 1, createdAt: -1 });

export const PrintRequest = mongoose.model<IPrintRequest>('PrintRequest', printRequestSchema);
