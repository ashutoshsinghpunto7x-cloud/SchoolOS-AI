import mongoose, { Document, Schema } from 'mongoose';

/** The principal's "finish this syllabus by" date for a class's subject (or for
 *  every subject of the class when `subject` is empty). It belongs to the class,
 *  not to any teacher, so it survives a teacher leaving. Teachers never set it. */
export interface IPlanDeadline extends Document {
  schoolId: string;
  academicYearId: string;
  class: string;
  subject: string;       // '' = every subject of the class
  finishBy: string;      // 'YYYY-MM-DD'
  note?: string;
  setBy: string;
  setByName: string;
  createdAt: Date;
  updatedAt: Date;
}

const planDeadlineSchema = new Schema<IPlanDeadline>(
  {
    schoolId:       { type: String, required: true },
    academicYearId: { type: String, required: true },
    class:          { type: String, required: true, trim: true },
    subject:        { type: String, default: '', trim: true },
    finishBy:       { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    note:           { type: String, trim: true, maxlength: 300 },
    setBy:          { type: String, required: true },
    setByName:      { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);

planDeadlineSchema.index({ schoolId: 1, academicYearId: 1, class: 1, subject: 1 }, { unique: true });

export const PlanDeadline = mongoose.model<IPlanDeadline>('PlanDeadline', planDeadlineSchema);
