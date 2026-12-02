import mongoose, { Document, Schema } from 'mongoose';

export interface ITeacherFeedback extends Document {
  schoolId: string;
  parentUserId: string;
  studentId: string;
  class: string;
  section: string;
  /** Academic year, e.g. `2026-27` (April–March). One response per child per year. */
  academicYear: string;
  answers: { questionId: string; value: string }[];
  appreciation?: string;
  suggestion?: string;
  createdAt: Date;
}

const schema = new Schema<ITeacherFeedback>(
  {
    schoolId: { type: String, required: true },
    parentUserId: { type: String, required: true },
    studentId: { type: String, required: true },
    class: { type: String, required: true, trim: true },
    section: { type: String, required: true, trim: true },
    academicYear: { type: String, required: true },
    answers: [{ _id: false, questionId: { type: String, required: true }, value: { type: String, required: true } }],
    appreciation: { type: String, trim: true, maxlength: 1000 },
    suggestion: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

schema.index({ schoolId: 1, studentId: 1, academicYear: 1 }, { unique: true });
schema.index({ schoolId: 1, academicYear: 1 });

export const TeacherFeedback = mongoose.model<ITeacherFeedback>('TeacherFeedback', schema);
