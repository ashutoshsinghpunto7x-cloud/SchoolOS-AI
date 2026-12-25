import { Schema, model } from 'mongoose';

/**
 * One record per approval card that was confirmed, so a double tap, or a second try after a lost
 * connection, returns the first result instead of sending the notice twice. `_id` is
 * school:user:card, which makes it unique without waiting for an index to be built.
 */
export interface IAssistantConfirm {
  _id: string;
  schoolId: string;
  status: 'running' | 'done' | 'failed';
  summary?: string;
  notifiedCount?: number;
  startedAt: Date;
}

const schema = new Schema<IAssistantConfirm>({
  _id: { type: String, required: true },
  schoolId: { type: String, required: true },
  status: { type: String, enum: ['running', 'done', 'failed'], required: true },
  summary: { type: String },
  notifiedCount: { type: Number },
  startedAt: { type: Date, required: true },
}, { versionKey: false });

schema.index({ startedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 });

export const AssistantConfirm = model<IAssistantConfirm>('AssistantConfirm', schema);
