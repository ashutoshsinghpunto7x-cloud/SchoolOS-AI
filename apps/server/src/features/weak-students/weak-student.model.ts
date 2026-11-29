import mongoose, { Document, Schema } from 'mongoose';

// A weak-student flag belongs to the CLASS (class + section + subject + year),
// never to a teacher — so when a teacher leaves, the next one inherits the
// whole list. `changedBy*` is only attribution.
//
// status 'weak'     → the teacher has marked this student weak in this subject.
// status 'not_weak' → the teacher reviewed and said no (dismissed a suggestion,
//                     or removed a flag). Kept so it is never re-suggested.

export type WeakStatus = 'weak' | 'not_weak';

export interface IWeakStudentHistory {
  status: WeakStatus;
  by: string;
  byName: string;
  at: Date;
}

export interface IWeakStudentFlag extends Document {
  schoolId: string;
  academicYearId: string;
  class: string;      // canonical key (see classNameKey), e.g. '5' for both "5" and "V"
  section: string;
  subject: string;
  studentId: string;
  studentName: string;
  status: WeakStatus;
  /** Average % when it was flagged — a snapshot for context, not a live value. */
  percentAtFlag?: number;
  history: IWeakStudentHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const historySchema = new Schema<IWeakStudentHistory>(
  {
    status: { type: String, enum: ['weak', 'not_weak'], required: true },
    by:     { type: String, required: true },
    byName: { type: String, required: true },
    at:     { type: Date, required: true },
  },
  { _id: false },
);

const weakStudentSchema = new Schema<IWeakStudentFlag>(
  {
    schoolId:       { type: String, required: true },
    academicYearId: { type: String, required: true },
    class:          { type: String, required: true, trim: true },
    section:        { type: String, required: true, trim: true },
    subject:        { type: String, required: true, trim: true },
    studentId:      { type: String, required: true },
    studentName:    { type: String, required: true, trim: true },
    status:         { type: String, enum: ['weak', 'not_weak'], required: true },
    percentAtFlag:  { type: Number, min: 0, max: 100 },
    history:        { type: [historySchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

weakStudentSchema.index(
  { schoolId: 1, academicYearId: 1, class: 1, section: 1, subject: 1, studentId: 1 },
  { unique: true },
);

export const WeakStudentFlag = mongoose.model<IWeakStudentFlag>('WeakStudentFlag', weakStudentSchema);

// ── Principal-set cutoff ─────────────────────────────────────────────────────

export const DEFAULT_WEAK_CUTOFF_PERCENT = 40;

export interface IWeakStudentConfig extends Document {
  schoolId: string;
  cutoffPercent: number;
  setBy: string;
  setByName: string;
}

const configSchema = new Schema<IWeakStudentConfig>(
  {
    schoolId:      { type: String, required: true, unique: true },
    cutoffPercent: { type: Number, required: true, min: 5, max: 90 },
    setBy:         { type: String, required: true },
    setByName:     { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);

export const WeakStudentConfig = mongoose.model<IWeakStudentConfig>('WeakStudentConfig', configSchema);
