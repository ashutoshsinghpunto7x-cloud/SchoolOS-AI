import { z } from 'zod';
import type { UserRole } from '@schoolos/types';
import { ChatMessage, ChatReadState } from './staff-chat.model';
import { User } from '../users/user.model';
import { AuthContext } from '../../lib/auth-context';
import { ForbiddenError, ValidationError } from '../../middlewares/errorHandler';
import { notificationService } from '../notifications/notification.service';

/** Every school-staff role gets WhatsApp-style chat. Parents and SchoolOS-internal
 *  (Ops Centre) roles are deliberately excluded. */
export const CHAT_ROLES: UserRole[] = [
  'admin', 'principal', 'incharge', 'academic_coordinator', 'teacher',
  'reception', 'accountant', 'operations_manager', 'driver',
];
/** Roles that could see legacy 'direct:<teacherId>' administration threads. */
const LEGACY_ADMIN_ROLES = ['admin', 'principal', 'incharge', 'academic_coordinator'];
/** Group posts from these roles notify everyone (announcement-like); others only bump the badge. */
const BROADCAST_ROLES = ['admin', 'principal', 'incharge'];

const GROUP = 'group';
const LEGACY_PREFIX = 'direct:';
const DM_PREFIX = 'dm:';

export const sendChatSchema = z.object({
  body: z.string({ required_error: 'Message is required' }).trim().min(1, 'Message is required').max(2000),
});

const isChatRole = (role: string) => CHAT_ROLES.includes(role as UserRole);

export const dmKey = (a: string, b: string) => `${DM_PREFIX}${[a, b].sort().join(':')}`;

function parseDm(roomKey: string): [string, string] | null {
  if (!roomKey.startsWith(DM_PREFIX)) return null;
  const parts = roomKey.slice(DM_PREFIX.length).split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1] || parts[0] === parts[1]) return null;
  if (dmKey(parts[0], parts[1]) !== roomKey) return null; // must be canonical (sorted)
  return [parts[0], parts[1]];
}

interface ContactLike { _id: unknown; firstName: string; lastName: string; role: string }

const fullName = (u: { firstName?: string; lastName?: string }) => `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || 'Staff member';

async function findChatUser(schoolId: string, userId: string) {
  if (!/^[a-f0-9]{24}$/i.test(userId)) return null;
  return User.findOne({ _id: userId, schoolId, role: { $in: CHAT_ROLES }, status: 'active' })
    .select('firstName lastName role').lean() as unknown as Promise<ContactLike | null>;
}

/** Throws unless the caller may read/write this room. Returns the DM peer id, if any. */
function assertAccess(roomKey: string, ctx: AuthContext): { peerId?: string } {
  if (!isChatRole(ctx.role)) throw new ForbiddenError('You do not have access to chat');
  if (roomKey === GROUP) return {};
  const dm = parseDm(roomKey);
  if (dm) {
    if (!dm.includes(ctx.userId)) throw new ForbiddenError('You do not have access to this chat');
    return { peerId: dm[0] === ctx.userId ? dm[1] : dm[0] };
  }
  if (roomKey.startsWith(LEGACY_PREFIX) && roomKey.length > LEGACY_PREFIX.length) {
    if (LEGACY_ADMIN_ROLES.includes(ctx.role)) return {};
    if (roomKey === `${LEGACY_PREFIX}${ctx.userId}`) return {};
    throw new ForbiddenError('You do not have access to this chat');
  }
  throw new ValidationError('Unknown chat room');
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

type RoomType = 'group' | 'direct';
interface RoomSummary {
  roomKey: string;
  type: RoomType;
  title: string;
  peerUserId?: string;
  peerRole?: string;
  unreadCount: number;
  lastMessage?: { body: string; senderName: string; senderUserId: string; createdAt: string };
}

/** The caller's conversations: the All Staff group (always) plus every 1:1 chat
 *  that has at least one message, each with last message + unread count. */
async function conversations(ctx: AuthContext): Promise<RoomSummary[]> {
  if (!isChatRole(ctx.role)) throw new ForbiddenError('You do not have access to chat');

  const legacyMatch = LEGACY_ADMIN_ROLES.includes(ctx.role)
    ? { roomKey: { $regex: `^${LEGACY_PREFIX}` } }
    : ctx.role === 'teacher' ? { roomKey: `${LEGACY_PREFIX}${ctx.userId}` } : null;

  const lasts = await ChatMessage.aggregate<{ _id: string; last: MessageLike }>([
    { $match: { schoolId: ctx.schoolId, $or: [{ roomKey: GROUP }, { participantIds: ctx.userId }, ...(legacyMatch ? [legacyMatch] : [])] } },
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$roomKey', last: { $first: '$$ROOT' } } },
  ]);

  // Resolve titles: DM peers and legacy-thread teachers.
  const peerIds = new Set<string>();
  for (const l of lasts) {
    const dm = parseDm(l._id);
    if (dm) peerIds.add(dm[0] === ctx.userId ? dm[1] : dm[0]);
    else if (l._id.startsWith(LEGACY_PREFIX) && ctx.role !== 'teacher') peerIds.add(l._id.slice(LEGACY_PREFIX.length));
  }
  const validIds = [...peerIds].filter((id) => /^[a-f0-9]{24}$/i.test(id));
  const people = validIds.length
    ? await User.find({ _id: { $in: validIds }, schoolId: ctx.schoolId }).select('firstName lastName role').lean() as unknown as ContactLike[]
    : [];
  const personById = new Map(people.map((p) => [String(p._id), p]));

  const rooms: RoomSummary[] = [{ roomKey: GROUP, type: 'group', title: 'All Staff', unreadCount: 0 }];
  for (const l of lasts) {
    if (l._id === GROUP) continue;
    const dm = parseDm(l._id);
    if (dm) {
      const peerId = dm[0] === ctx.userId ? dm[1] : dm[0];
      const p = personById.get(peerId);
      rooms.push({ roomKey: l._id, type: 'direct', title: p ? fullName(p) : (l.last.senderUserId === peerId ? l.last.senderName : 'Former staff'), peerUserId: peerId, peerRole: p?.role, unreadCount: 0 });
    } else if (l._id.startsWith(LEGACY_PREFIX)) {
      const teacherId = l._id.slice(LEGACY_PREFIX.length);
      const p = personById.get(teacherId);
      rooms.push({
        roomKey: l._id, type: 'direct', unreadCount: 0,
        title: ctx.role === 'teacher' ? 'School Administration' : `${p ? fullName(p) : 'Teacher'} · Admin thread`,
        peerRole: ctx.role === 'teacher' ? 'admin' : 'teacher',
      });
    }
  }

  const lastByKey = new Map(lasts.map((l) => [l._id, l.last]));
  const reads = await ChatReadState.find({ userId: ctx.userId, roomKey: { $in: rooms.map((r) => r.roomKey) } }).lean();
  const readByKey = new Map(reads.map((r) => [r.roomKey, r.lastReadAt]));

  await Promise.all(rooms.map(async (room) => {
    const last = lastByKey.get(room.roomKey);
    if (!last) return;
    room.lastMessage = { body: last.body.slice(0, 120), senderName: last.senderName, senderUserId: last.senderUserId, createdAt: last.createdAt.toISOString() };
    const since = readByKey.get(room.roomKey);
    // Only rooms whose newest message is someone else's and newer than my last read can have unread messages.
    if (last.senderUserId === ctx.userId || (since && last.createdAt <= since)) return;
    room.unreadCount = await ChatMessage.countDocuments({
      schoolId: ctx.schoolId, roomKey: room.roomKey, senderUserId: { $ne: ctx.userId },
      ...(since ? { createdAt: { $gt: since } } : {}),
    });
  }));

  // Newest conversation first (like WhatsApp); the group sits wherever its last message puts it,
  // but stays on top when it has never been used.
  rooms.sort((a, b) => {
    const ta = a.lastMessage?.createdAt ?? (a.type === 'group' ? '9' : '');
    const tb = b.lastMessage?.createdAt ?? (b.type === 'group' ? '9' : '');
    return tb.localeCompare(ta);
  });
  return rooms;
}

export const staffChatService = {
  async listRooms(ctx: AuthContext) {
    const [rooms, contactDocs] = await Promise.all([
      conversations(ctx),
      User.find({ schoolId: ctx.schoolId, role: { $in: CHAT_ROLES }, status: 'active', _id: { $ne: ctx.userId } })
        .select('firstName lastName role').sort({ firstName: 1, lastName: 1 }).lean() as unknown as Promise<ContactLike[]>,
    ]);
    const contacts = contactDocs.map((c) => ({
      userId: String(c._id), name: fullName(c), role: c.role, roomKey: dmKey(ctx.userId, String(c._id)),
    }));
    return { rooms, contacts, totalUnread: rooms.reduce((s, r) => s + r.unreadCount, 0) };
  },

  /** Lightweight badge poll for the topbar chat icon. */
  async unread(ctx: AuthContext) {
    const rooms = await conversations(ctx);
    return { totalUnread: rooms.reduce((s, r) => s + r.unreadCount, 0), unreadChats: rooms.filter((r) => r.unreadCount > 0).length };
  },

  async listMessages(roomKey: string, query: { before?: string }, ctx: AuthContext) {
    const { peerId } = assertAccess(roomKey, ctx);
    const before = query.before ? new Date(query.before) : undefined;
    const docs = await ChatMessage.find({
      schoolId: ctx.schoolId, roomKey,
      ...(before && !Number.isNaN(+before) ? { createdAt: { $lt: before } } : {}),
    }).sort({ createdAt: -1 }).limit(50).lean() as unknown as MessageLike[];
    await markRead(ctx, roomKey);
    // WhatsApp-style read ticks for 1:1 chats: when the other person last opened this chat.
    const peerRead = peerId ? await ChatReadState.findOne({ userId: peerId, roomKey }).lean() : null;
    return {
      messages: docs.reverse().map(serialize),
      hasMore: docs.length === 50,
      peerLastReadAt: peerRead?.lastReadAt ? new Date(peerRead.lastReadAt).toISOString() : undefined,
    };
  },

  async sendMessage(roomKey: string, rawInput: unknown, ctx: AuthContext) {
    const { peerId } = assertAccess(roomKey, ctx);
    const { body } = sendChatSchema.parse(rawInput);
    if (peerId && !(await findChatUser(ctx.schoolId, peerId))) {
      throw new ValidationError('This staff member is no longer available to chat');
    }
    const doc = await ChatMessage.create({
      schoolId: ctx.schoolId, roomKey, senderUserId: ctx.userId, senderName: ctx.displayName, senderRole: ctx.role, body,
      ...(peerId ? { participantIds: [ctx.userId, peerId].sort() } : {}),
    });
    await markRead(ctx, roomKey);

    // Best-effort in-app notification (bell + push). Ordinary group chatter only
    // bumps the unread badge, to avoid a notification per chat line.
    try {
      const preview = body.length > 100 ? `${body.slice(0, 100)}…` : body;
      const payload = { roomKey };
      if (peerId) {
        await notificationService.sendToUser({
          recipientUserId: peerId, type: 'message', title: `New chat from ${ctx.displayName}`, body: preview, payload,
        }, ctx);
      } else if (roomKey.startsWith(LEGACY_PREFIX)) {
        if (ctx.role === 'teacher') {
          await notificationService.sendToApprovers({ type: 'message', title: `Chat from ${ctx.displayName}`, body: preview, payload }, ctx);
        } else {
          await notificationService.sendToUser({
            recipientUserId: roomKey.slice(LEGACY_PREFIX.length), type: 'message',
            title: `New chat from ${ctx.displayName}`, body: preview, payload,
          }, ctx);
        }
      } else if (BROADCAST_ROLES.includes(ctx.role)) {
        const staff = await User.find({ schoolId: ctx.schoolId, role: { $in: CHAT_ROLES }, status: 'active', _id: { $ne: ctx.userId } })
          .select('_id').lean() as unknown as { _id: unknown }[];
        await Promise.all(staff.map((s) => notificationService.sendToUser({
          recipientUserId: String(s._id), type: 'message', title: `All Staff: ${ctx.displayName}`, body: preview, payload,
        }, ctx)));
      }
    } catch { /* chat delivery must not fail on notification errors */ }

    return serialize(doc as unknown as MessageLike);
  },
};
