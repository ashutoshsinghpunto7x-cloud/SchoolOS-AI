import { z } from 'zod';
import { ChatMessage, ChatReadState } from './staff-chat.model';
import { User } from '../users/user.model';
import { AuthContext } from '../../lib/auth-context';
import { ForbiddenError, ValidationError } from '../../middlewares/errorHandler';
import { notificationService } from '../notifications/notification.service';

const STAFF_ROLES = ['admin', 'principal', 'incharge', 'academic_coordinator'];
const GROUP = 'group';
const DIRECT_PREFIX = 'direct:';

export const sendChatSchema = z.object({
  body: z.string({ required_error: 'Message is required' }).trim().min(1, 'Message is required').max(2000),
});

const isStaff = (role: string) => STAFF_ROLES.includes(role);

function assertAccess(roomKey: string, ctx: AuthContext): void {
  if (roomKey === GROUP) {
    if (isStaff(ctx.role) || ctx.role === 'teacher') return;
  } else if (roomKey.startsWith(DIRECT_PREFIX) && roomKey.length > DIRECT_PREFIX.length) {
    if (isStaff(ctx.role)) return;
    if (ctx.role === 'teacher' && roomKey === `${DIRECT_PREFIX}${ctx.userId}`) return;
  } else {
    throw new ValidationError('Unknown chat room');
  }
  throw new ForbiddenError('You do not have access to this chat');
}

interface MessageLike {
  _id: unknown; roomKey: string; senderUserId: string; senderName: string; senderRole: string; body: string; createdAt: Date;
}

function serialize(m: MessageLike) {
  return {
    _id: String(m._id), roomKey: m.roomKey, senderUserId: m.senderUserId, senderName: m.senderName,
    senderRole: m.senderRole, body: m.body, createdAt: m.createdAt.toISOString(),
  };
}

async function markRead(ctx: AuthContext, roomKey: string): Promise<void> {
  await ChatReadState.updateOne(
    { userId: ctx.userId, roomKey },
    { $set: { schoolId: ctx.schoolId, lastReadAt: new Date() } },
    { upsert: true },
  );
}

export const staffChatService = {
  /** Rooms visible to the caller, with last message + unread count. A teacher
   *  sees the group room and their own thread; staff see the group room and a
   *  thread for every active teacher. */
  async listRooms(ctx: AuthContext) {
    const staff = isStaff(ctx.role);
    if (!staff && ctx.role !== 'teacher') throw new ForbiddenError('You do not have access to chat');

    const rooms: { roomKey: string; type: 'group' | 'direct'; title: string }[] = [{ roomKey: GROUP, type: 'group', title: 'All Teachers' }];
    if (staff) {
      const teachers = await User.find({ schoolId: ctx.schoolId, role: 'teacher', status: 'active' })
        .select('firstName lastName').lean() as unknown as { _id: unknown; firstName: string; lastName: string }[];
      for (const t of teachers) {
        rooms.push({ roomKey: `${DIRECT_PREFIX}${String(t._id)}`, type: 'direct', title: `${t.firstName} ${t.lastName}`.trim() });
      }
    } else {
      rooms.push({ roomKey: `${DIRECT_PREFIX}${ctx.userId}`, type: 'direct', title: 'School Administration' });
    }
    const keys = rooms.map((r) => r.roomKey);

    const [lasts, reads] = await Promise.all([
      ChatMessage.aggregate<{ _id: string; last: MessageLike }>([
        { $match: { schoolId: ctx.schoolId, roomKey: { $in: keys } } },
        { $sort: { createdAt: -1 } },
        { $group: { _id: '$roomKey', last: { $first: '$$ROOT' } } },
      ]),
      ChatReadState.find({ userId: ctx.userId, roomKey: { $in: keys } }).lean(),
    ]);
    const lastByKey = new Map(lasts.map((l) => [l._id, l.last]));
    const readByKey = new Map(reads.map((r) => [r.roomKey, r.lastReadAt]));

    const result = await Promise.all(rooms.map(async (room) => {
      const last = lastByKey.get(room.roomKey);
      const since = readByKey.get(room.roomKey);
      // Only rooms whose newest message is someone else's and newer than my last read can have unread messages.
      const maybeUnread = !!last && last.senderUserId !== ctx.userId && (!since || last.createdAt > since);
      const unreadCount = maybeUnread
        ? await ChatMessage.countDocuments({
            schoolId: ctx.schoolId, roomKey: room.roomKey, senderUserId: { $ne: ctx.userId },
            ...(since ? { createdAt: { $gt: since } } : {}),
          })
        : 0;
      return {
        ...room, unreadCount,
        lastMessage: last ? { body: last.body.slice(0, 120), senderName: last.senderName, createdAt: last.createdAt.toISOString() } : undefined,
      };
    }));

    // Group room pinned on top, then conversations by newest message, then the rest alphabetically.
    result.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'group' ? -1 : 1;
      const ta = a.lastMessage?.createdAt ?? '';
      const tb = b.lastMessage?.createdAt ?? '';
      return ta === tb ? a.title.localeCompare(b.title) : tb.localeCompare(ta);
    });
    return { rooms: result, totalUnread: result.reduce((s, r) => s + r.unreadCount, 0) };
  },

  async listMessages(roomKey: string, query: { before?: string }, ctx: AuthContext) {
    assertAccess(roomKey, ctx);
    const before = query.before ? new Date(query.before) : undefined;
    const docs = await ChatMessage.find({
      schoolId: ctx.schoolId, roomKey,
      ...(before && !Number.isNaN(+before) ? { createdAt: { $lt: before } } : {}),
    }).sort({ createdAt: -1 }).limit(50).lean() as unknown as MessageLike[];
    await markRead(ctx, roomKey);
    return { messages: docs.reverse().map(serialize), hasMore: docs.length === 50 };
  },

  async sendMessage(roomKey: string, rawInput: unknown, ctx: AuthContext) {
    assertAccess(roomKey, ctx);
    const { body } = sendChatSchema.parse(rawInput);
    const doc = await ChatMessage.create({
      schoolId: ctx.schoolId, roomKey, senderUserId: ctx.userId, senderName: ctx.displayName, senderRole: ctx.role, body,
    });
    await markRead(ctx, roomKey);

    // Best-effort in-app notification (bell + push). Teacher replies in the
    // group room are not notified, to avoid a notification per chat line.
    try {
      const preview = body.length > 100 ? `${body.slice(0, 100)}…` : body;
      const payload = { roomKey };
      if (roomKey.startsWith(DIRECT_PREFIX)) {
        if (isStaff(ctx.role)) {
          await notificationService.sendToUser({
            recipientUserId: roomKey.slice(DIRECT_PREFIX.length), type: 'message',
            title: `New chat from ${ctx.displayName}`, body: preview, payload,
          }, ctx);
        } else {
          await notificationService.sendToApprovers({ type: 'message', title: `Chat from ${ctx.displayName}`, body: preview, payload }, ctx);
        }
      } else if (isStaff(ctx.role)) {
        const teachers = await User.find({ schoolId: ctx.schoolId, role: 'teacher', status: 'active' }).select('_id').lean() as unknown as { _id: unknown }[];
        await Promise.all(teachers.map((t) => notificationService.sendToUser({
          recipientUserId: String(t._id), type: 'message', title: `All Teachers: ${ctx.displayName}`, body: preview, payload,
        }, ctx)));
      }
    } catch { /* chat delivery must not fail on notification errors */ }

    return serialize(doc as unknown as MessageLike);
  },
};
