import mongoose, { Document, Schema } from 'mongoose';

// Remembers which "What's new" announcements a user has already seen, so the popup
// never reappears on another browser/device or after a re-login.
export interface IAnnouncementSeen extends Document {
  userId: string;
  releaseId: string;
  createdAt: Date;
}

const announcementSeenSchema = new Schema<IAnnouncementSeen>(
  {
    userId:    { type: String, required: true, index: true },
    releaseId: { type: String, required: true, trim: true, maxlength: 100 },
  },
  { timestamps: true },
);
announcementSeenSchema.index({ userId: 1, releaseId: 1 }, { unique: true });

export const AnnouncementSeenModel =
  mongoose.models.AnnouncementSeen ?? mongoose.model<IAnnouncementSeen>('AnnouncementSeen', announcementSeenSchema);
