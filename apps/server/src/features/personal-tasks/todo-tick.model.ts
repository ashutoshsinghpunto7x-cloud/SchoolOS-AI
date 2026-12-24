import mongoose, { Schema } from 'mongoose';

/**
 * Which live to-dos (approvals, cover, events on the "To do today" card) a user
 * ticked or hid on one day, so the phone and the laptop show the same card.
 * One document per user, list and day; old days expire on their own.
 */
export interface ITodoTick {
  _id: string;
  schoolId: string;
  userId: string;
  list: string;
  /** "YYYY-MM-DD" in the user's local calendar. */
  date: string;
  ids: string[];
  expiresAt: Date;
}

const schema = new Schema<ITodoTick>(
  {
    _id: { type: String, required: true },
    schoolId: { type: String, required: true },
    userId: { type: String, required: true },
    list: { type: String, required: true },
    date: { type: String, required: true },
    ids: { type: [String], default: [] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false, _id: false },
);

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const TodoTick = mongoose.model<ITodoTick>('TodoTick', schema);
