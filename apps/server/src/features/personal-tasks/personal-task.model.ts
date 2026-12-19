import mongoose, { Schema } from 'mongoose';

/**
 * A staff member's own to-do (principal's "To do today" card / assistant
 * "remind me…"). The id is made on the device so a task can be created
 * offline and synced later without duplicates.
 */
export interface IPersonalTask {
  _id: string;
  schoolId: string;
  userId: string;
  title: string;
  /** "YYYY-MM-DD" in the user's local calendar. */
  date: string;
  /** "HH:MM" 24h local, when a reminder is wanted. */
  time?: string;
  /** The reminder moment as an absolute instant (worked out on the device, so time zones never matter). */
  dueAt?: Date;
  done: boolean;
  /** The reminder popup was dismissed on some device: don't ring again anywhere. */
  reminderDismissed: boolean;
  headsUpPushedAt?: Date;
  pushedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<IPersonalTask>(
  {
    _id: { type: String, required: true },
    schoolId: { type: String, required: true },
    userId: { type: String, required: true },
    title: { type: String, required: true, maxlength: 200 },
    date: { type: String, required: true },
    time: { type: String },
    dueAt: { type: Date },
    done: { type: Boolean, default: false },
    reminderDismissed: { type: Boolean, default: false },
    headsUpPushedAt: { type: Date },
    pushedAt: { type: Date },
  },
  { timestamps: true, versionKey: false, _id: false },
);

schema.index({ userId: 1, date: 1 });
// The push job's scan: reminders still to ring.
schema.index({ dueAt: 1, pushedAt: 1 }, { partialFilterExpression: { dueAt: { $exists: true } } });

export const PersonalTask = mongoose.model<IPersonalTask>('PersonalTask', schema);
