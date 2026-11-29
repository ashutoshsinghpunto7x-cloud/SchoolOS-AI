import mongoose, { Document, Schema } from 'mongoose';

/** A room is identified by a deterministic key, not a collection:
 *  'group' (everyone: staff + all teachers) or 'direct:<teacherUserId>'
 *  (that teacher with school administration). */
export interface IChatMessage extends Document {
  schoolId: string;
  roomKey: string;
  senderUserId: string;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: Date;
}

const chatMessageSchema = new Schema<IChatMessage>(
  {
    schoolId:     { type: String, required: true },
    roomKey:      { type: String, required: true },
    senderUserId: { type: String, required: true },
    senderName:   { type: String, required: true, trim: true },
    senderRole:   { type: String, required: true },
    body:         { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);
chatMessageSchema.index({ schoolId: 1, roomKey: 1, createdAt: -1 });

export const ChatMessage = mongoose.model<IChatMessage>('ChatMessage', chatMessageSchema);

export interface IChatReadState extends Document {
  schoolId: string;
  userId: string;
  roomKey: string;
  lastReadAt: Date;
}

const chatReadStateSchema = new Schema<IChatReadState>(
  {
    schoolId:   { type: String, required: true },
    userId:     { type: String, required: true },
    roomKey:    { type: String, required: true },
    lastReadAt: { type: Date, required: true },
  },
  { versionKey: false }
);
chatReadStateSchema.index({ userId: 1, roomKey: 1 }, { unique: true });

export const ChatReadState = mongoose.model<IChatReadState>('ChatReadState', chatReadStateSchema);
