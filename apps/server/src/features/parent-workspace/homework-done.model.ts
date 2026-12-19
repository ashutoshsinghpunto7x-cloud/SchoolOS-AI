import mongoose, { Document, Schema } from 'mongoose';

/** A parent ticked one homework as done for one child. No row = not done. */
export interface IHomeworkDone extends Document {
  schoolId: string;
  studentId: string;
  postId: string;
  doneBy: string;
  createdAt: Date;
}

const homeworkDoneSchema = new Schema<IHomeworkDone>(
  {
    schoolId:  { type: String, required: true },
    studentId: { type: String, required: true },
    postId:    { type: String, required: true },
    doneBy:    { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

homeworkDoneSchema.index({ schoolId: 1, studentId: 1, postId: 1 }, { unique: true });

export const HomeworkDone = mongoose.model<IHomeworkDone>('HomeworkDone', homeworkDoneSchema);
