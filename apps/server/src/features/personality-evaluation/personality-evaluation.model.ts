import mongoose, { Document, Schema } from 'mongoose';
import type { SavePersonalityParentSummary } from '@schoolos/types';

export interface IPersonalityEvaluation extends Document {
  schoolId: string;
  studentId: string;
  class: string;
  section: string;
  /** `YYYY-N` bi-monthly cycle, see personalityCycleKeyForDate in @schoolos/types. */
  cycleKey: string;
  /** Qualitative answers — option ids per question. No scores, no grades. */
  answers: { questionId: string; values: string[] }[];
  /** Teacher's private observation — never exposed to parents. */
  note?: string;
  /** What parents read, checked by the teacher. Dropped when the answers change. */
  parentSummary?: SavePersonalityParentSummary & { checkedByName: string; checkedAt: Date };
  status: 'draft' | 'submitted';
  evaluatedById: string;
  evaluatedByName: string;
  submittedAt?: Date;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IPersonalityEvaluation>(
  {
    schoolId: { type: String, required: true },
    studentId: { type: String, required: true },
    class: { type: String, required: true, trim: true },
    section: { type: String, required: true, trim: true },
    cycleKey: { type: String, required: true },
    answers: [{ _id: false, questionId: { type: String, required: true }, values: { type: [String], default: [] } }],
    note: { type: String, trim: true, maxlength: 1000 },
    parentSummary: {
      type: new Schema({
        hi: { type: String, required: true, trim: true, maxlength: 800 },
        en: { type: String, required: true, trim: true, maxlength: 800 },
        tryHi: { type: String, required: true, trim: true, maxlength: 400 },
        tryEn: { type: String, required: true, trim: true, maxlength: 400 },
        fromAi: { type: Boolean },
        checkedByName: { type: String, required: true },
        checkedAt: { type: Date, required: true },
      }, { _id: false }),
      default: undefined,
    },
    status: { type: String, enum: ['draft', 'submitted'], default: 'draft' },
    evaluatedById: { type: String, required: true },
    evaluatedByName: { type: String, required: true },
    submittedAt: { type: Date },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false },
);

schema.index({ schoolId: 1, studentId: 1, cycleKey: 1 }, { unique: true });
schema.index({ schoolId: 1, class: 1, section: 1, cycleKey: 1 });

export const PersonalityEvaluation = mongoose.model<IPersonalityEvaluation>('PersonalityEvaluation', schema);
