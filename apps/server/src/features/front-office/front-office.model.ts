import mongoose, { Document, Schema } from 'mongoose';
import type { DeskRegisterKind, FrontOfficeContactGroup } from '@schoolos/types';

// Reception dashboard data that had no home elsewhere: the desk phone book and
// the simple "write it in the book" registers (calls, parcels, lost and found,
// certificates). All four registers share one shape, so they share one model.

export interface IFrontOfficeContact extends Document {
  schoolId: string;
  name: string;
  work?: string;
  phone: string;
  group: FrontOfficeContactGroup;
  createdBy: string;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const contactSchema = new Schema<IFrontOfficeContact>(
  {
    schoolId:  { type: String, required: true },
    name:      { type: String, required: true, trim: true, maxlength: 120 },
    work:      { type: String, trim: true, maxlength: 120 },
    phone:     { type: String, required: true, trim: true, maxlength: 20 },
    group:     { type: String, enum: ['vendor', 'emergency', 'other'], required: true },
    createdBy: { type: String, required: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date },
    deletedBy: { type: String },
  },
  { timestamps: true, versionKey: false },
);
contactSchema.index({ schoolId: 1, isDeleted: 1, name: 1 });

export const FrontOfficeContact = mongoose.model<IFrontOfficeContact>('FrontOfficeContact', contactSchema);

export interface IDeskRegisterEntry extends Document {
  schoolId: string;
  kind: DeskRegisterKind;
  personName: string;
  phone?: string;
  subject: string;
  note?: string;
  status: 'open' | 'done';
  doneAt?: Date;
  doneNote?: string;
  recordedById: string;
  recordedByName: string;
  isDeleted: boolean;
  deletedAt?: Date;
  deletedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const deskRegisterSchema = new Schema<IDeskRegisterEntry>(
  {
    schoolId:       { type: String, required: true },
    kind:           { type: String, enum: ['call', 'parcel', 'lost_found', 'certificate'], required: true },
    personName:     { type: String, required: true, trim: true, maxlength: 120 },
    phone:          { type: String, trim: true, maxlength: 20 },
    subject:        { type: String, required: true, trim: true, maxlength: 200 },
    note:           { type: String, trim: true, maxlength: 500 },
    status:         { type: String, enum: ['open', 'done'], default: 'open' },
    doneAt:         { type: Date },
    doneNote:       { type: String, trim: true, maxlength: 200 },
    recordedById:   { type: String, required: true },
    recordedByName: { type: String, required: true },
    isDeleted:      { type: Boolean, default: false },
    deletedAt:      { type: Date },
    deletedBy:      { type: String },
  },
  { timestamps: true, versionKey: false },
);
deskRegisterSchema.index({ schoolId: 1, kind: 1, isDeleted: 1, status: 1, createdAt: -1 });

export const DeskRegisterEntry = mongoose.model<IDeskRegisterEntry>('DeskRegisterEntry', deskRegisterSchema);
