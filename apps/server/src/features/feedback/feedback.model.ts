import mongoose, { Document, Schema } from 'mongoose';

// In-app feedback from any school-facing role (teacher, principal, parent, ...).
// Lands in the Ops Centre "Feedback" screen where SchoolOS staff triage it.

export type FeedbackCategory = 'issue' | 'suggestion' | 'other';
export type FeedbackStatus = 'new' | 'in_progress' | 'resolved';

export interface IFeedback extends Document {
  schoolId: string;
  schoolName: string;
  userId: string;
  userName: string;
  role: string;
  category: FeedbackCategory;
  message: string;
  /** Screen the user was on when they sent it — helps reproduce issues. */
  page?: string;
  viaVoice: boolean;
  status: FeedbackStatus;
  opsNote?: string;
  /** Public reply from SchoolOS staff, delivered to the sender as a notification. */
  reply?: string;
  repliedAt?: Date;
  repliedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const feedbackSchema = new Schema<IFeedback>(
  {
    schoolId:   { type: String, required: true, index: true },
    schoolName: { type: String, default: '', trim: true },
    userId:     { type: String, required: true },
    userName:   { type: String, required: true, trim: true },
    role:       { type: String, required: true },
    category:   { type: String, enum: ['issue', 'suggestion', 'other'], default: 'issue' },
    message:    { type: String, required: true, trim: true, maxlength: 4000 },
    page:       { type: String, trim: true, maxlength: 300 },
    viaVoice:   { type: Boolean, default: false },
    status:     { type: String, enum: ['new', 'in_progress', 'resolved'], default: 'new', index: true },
    opsNote:    { type: String, trim: true, maxlength: 2000 },
    reply:      { type: String, trim: true, maxlength: 2000 },
    repliedAt:  { type: Date },
    repliedBy:  { type: String },
  },
  { timestamps: true, versionKey: false },
);

feedbackSchema.index({ createdAt: -1 });

export const Feedback = mongoose.model<IFeedback>('Feedback', feedbackSchema);
