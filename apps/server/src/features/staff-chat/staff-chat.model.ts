import mongoose, { Document, Schema } from 'mongoose';

/** A room is identified by a deterministic key, not a collection:
 *  'group' (all staff), 'dm:<userIdA>:<userIdB>' (a private 1:1 chat between
 *  any two staff members, ids sorted), or the legacy 'direct:<teacherUserId>'
 *  (that teacher with school administration — kept so old history stays). */
export interface IChatAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'audio' | 'file';
}

export interface IChatAck {
  userId: string;
  name: string;
  at: Date;
}

export interface IChatMessage extends Document {
  schoolId: string;
  roomKey: string;
  senderUserId: string;
  senderName: string;
  senderRole: string;
  /** Text, or the caption of an attachment (may be empty when an attachment is sent alone). */
  body: string;
  /** Photo / video / audio / document stored in GridFS (bucket 'staff_chat_media'). */
  attachment?: IChatAttachment;
  /** Set on 'dm:' rooms only — the two participants, so a user's chats can be found by index. */
  participantIds?: string[];
  /** Staff members who acknowledged this leadership/principal message. */
  acknowledgedBy?: IChatAck[];
  /** 'high' = leadership message that pops up on the recipient's screen until acknowledged. */
  priority?: 'high';
  /** In-app page the recipient can jump to from the popup (e.g. their attendance screen). */
  actionPath?: string;
  createdAt: Date;
}

const chatMessageSchema = new Schema<IChatMessage>(
  {
    schoolId:     { type: String, required: true },
    roomKey:      { type: String, required: true },
    senderUserId: { type: String, required: true },
    senderName:   { type: String, required: true, trim: true },
    senderRole:   { type: String, required: true },
    body:         { type: String, default: '', trim: true, maxlength: 2000 },
    attachment: {
      type: new Schema<IChatAttachment>({
        fileId:   { type: String, required: true },
        name:     { type: String, required: true, maxlength: 255 },
        mimeType: { type: String, required: true },
        size:     { type: Number, required: true },
        kind:     { type: String, enum: ['image', 'video', 'audio', 'file'], required: true },
      }, { _id: false }),
      default: undefined,
    },
    participantIds: { type: [String], default: undefined },
    acknowledgedBy: {
      type: [new Schema<IChatAck>({
        userId: { type: String, required: true },
        name:   { type: String, required: true },
        at:     { type: Date, default: Date.now },
      }, { _id: false })],
      default: undefined,
    },
    priority:   { type: String, enum: ['high'], default: undefined },
    actionPath: { type: String, maxlength: 200, default: undefined },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);
chatMessageSchema.index({ schoolId: 1, roomKey: 1, createdAt: -1 });
chatMessageSchema.index({ schoolId: 1, participantIds: 1, priority: 1, createdAt: -1 }, { partialFilterExpression: { priority: 'high' } });
chatMessageSchema.index({ schoolId: 1, participantIds: 1, createdAt: -1 });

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

/** A named staff group created by the principal (room key `grp:<_id>`).
 *  Only members can read/post; only GROUP_ADMIN_ROLES can create or change it. */
export interface IChatGroup extends Document {
  schoolId: string;
  name: string;
  description?: string;
  memberIds: string[];
  createdBy: string;
  createdByName: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const chatGroupSchema = new Schema<IChatGroup>(
  {
    schoolId:      { type: String, required: true },
    name:          { type: String, required: true, trim: true, maxlength: 80 },
    description:   { type: String, trim: true, maxlength: 300 },
    memberIds:     { type: [String], default: [] },
    createdBy:     { type: String, required: true },
    createdByName: { type: String, required: true, trim: true },
    isDeleted:     { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);
chatGroupSchema.index({ schoolId: 1, memberIds: 1, isDeleted: 1 });

export const ChatGroup = mongoose.model<IChatGroup>('ChatGroup', chatGroupSchema);
