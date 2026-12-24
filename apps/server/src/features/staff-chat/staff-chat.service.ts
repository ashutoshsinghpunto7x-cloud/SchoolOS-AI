import { z } from 'zod';
import type { UserRole } from '@schoolos/types';
import { ChatMessage, ChatReadState, ChatGroup, IChatAttachment } from './staff-chat.model';
import { saveImage, readImage, deleteImage } from '../../lib/image-store';
import { User } from '../users/user.model';
import { AuthContext } from '../../lib/auth-context';
import { ForbiddenError, NotFoundError, ValidationError } from '../../middlewares/errorHandler';
import { notificationService } from '../notifications/notification.service';
import { attendanceRepository } from '../attendance/attendance.repository';

const istToday = () => attendanceRepository.todayString();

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

/** Only these roles may create staff groups, change their members, or add contacts
 *  — the principal is the school's chat admin. */
export const GROUP_ADMIN_ROLES = ['principal', 'incharge', 'admin'];

const GROUP = 'group';
const GRP_PREFIX = 'grp:';
const LEGACY_PREFIX = 'direct:';
const DM_PREFIX = 'dm:';

export const sendChatSchema = z.object({
  body: z.string({ required_error: 'Message is required' }).trim().min(1, 'Message is required').max(2000),
});
const captionSchema = z.object({ body: z.string().trim().max(2000).optional().default('') });

export const CHAT_MEDIA_BUCKET = 'staff_chat_media';
export const CHAT_MEDIA_MAX_BYTES = 25 * 1024 * 1024;

const kindOf = (mime: string): IChatAttachment['kind'] =>
  mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'file';

/** One-line preview used in the chat list and notifications. */
export function previewOf(body: string, attachment?: IChatAttachment): string {
  if (!attachment) return body;
  const label = { image: '📷 Photo', video: '🎥 Video', audio: '🎵 Audio', file: `📄 ${attachment.name}` }[attachment.kind];
  return body ? `${label} · ${body}` : label;
}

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

export const createGroupSchema = z.object({
  name: z.string({ required_error: 'Group name is required' }).trim().min(2, 'Group name is required').max(80),
  description: z.string().trim().max(300).optional().default(''),
  memberIds: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).min(1, 'Add at least one member').max(500),
});
export const updateGroupSchema = createGroupSchema.partial();

const groupIdOf = (roomKey: string) => {
  const id = roomKey.slice(GRP_PREFIX.length);
  return /^[a-f0-9]{24}$/i.test(id) ? id : null;
};

async function loadGroup(roomKey: string, ctx: AuthContext) {
  const id = groupIdOf(roomKey);
  if (!id) throw new ValidationError('Unknown chat room');
  const group = await ChatGroup.findOne({ _id: id, schoolId: ctx.schoolId, isDeleted: false });
  if (!group) throw new NotFoundError('Group');
  return group;
}

/** Throws unless the caller may read/write this room. Returns the DM peer id / group, if any. */
async function assertAccess(roomKey: string, ctx: AuthContext): Promise<{ peerId?: string; memberIds?: string[] }> {
  if (!isChatRole(ctx.role)) throw new ForbiddenError('You do not have access to chat');
  if (roomKey === GROUP) return {};
  if (roomKey.startsWith(GRP_PREFIX)) {
    const group = await loadGroup(roomKey, ctx);
    if (!group.memberIds.includes(ctx.userId)) throw new ForbiddenError('You are not a member of this group');
    return { memberIds: group.memberIds };
  }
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
  _id: unknown; roomKey: string; senderUserId: string; senderName: string; senderRole: string; body: string;
  attachment?: IChatAttachment; createdAt: Date;
  priority?: 'high'; actionPath?: string; acknowledgedBy?: { userId: string; name: string; at: Date }[];
}

function serialize(m: MessageLike) {
  return {
    _id: String(m._id), roomKey: m.roomKey, senderUserId: m.senderUserId, senderName: m.senderName,
    senderRole: m.senderRole, body: m.body ?? '', createdAt: m.createdAt.toISOString(),
    ...(m.priority ? { priority: m.priority } : {}),
    ...(m.actionPath ? { actionPath: m.actionPath } : {}),
    ...(m.acknowledgedBy?.length ? { acknowledgedBy: m.acknowledgedBy.map((a) => ({
      userId: a.userId, name: a.name, at: new Date(a.at).toISOString(),
    })) } : {}),
    ...(m.attachment ? { attachment: {
      fileId: m.attachment.fileId, name: m.attachment.name, mimeType: m.attachment.mimeType,
      size: m.attachment.size, kind: m.attachment.kind,
    } } : {}),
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
  description?: string;
  memberCount?: number;
  /** True for principal-created groups (vs. the built-in All Staff group). */
  custom?: boolean;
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

  const myGroups = await ChatGroup.find({ schoolId: ctx.schoolId, isDeleted: false, memberIds: ctx.userId })
    .select('name description memberIds').lean() as unknown as { _id: unknown; name: string; description?: string; memberIds: string[] }[];
  const groupKeys = myGroups.map((g) => `${GRP_PREFIX}${String(g._id)}`);

  const lasts = await ChatMessage.aggregate<{ _id: string; last: MessageLike }>([
    { $match: { schoolId: ctx.schoolId, $or: [
      { roomKey: GROUP }, { participantIds: ctx.userId },
      ...(groupKeys.length ? [{ roomKey: { $in: groupKeys } }] : []),
      ...(legacyMatch ? [legacyMatch] : []),
    ] } },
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
  for (const g of myGroups) {
    rooms.push({
      roomKey: `${GRP_PREFIX}${String(g._id)}`, type: 'group', title: g.name, description: g.description || undefined,
      memberCount: g.memberIds.length, custom: true, unreadCount: 0,
    });
  }
  for (const l of lasts) {
    if (l._id === GROUP || l._id.startsWith(GRP_PREFIX)) continue;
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
    room.lastMessage = { body: previewOf(last.body ?? '', last.attachment).slice(0, 120), senderName: last.senderName, senderUserId: last.senderUserId, createdAt: last.createdAt.toISOString() };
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

interface DeliverExtra { priority?: 'high'; actionPath?: string }

async function deliver(roomKey: string, peerId: string | undefined, body: string, attachment: IChatAttachment | undefined, ctx: AuthContext, memberIds?: string[], extra: DeliverExtra = {}) {
  if (peerId && !(await findChatUser(ctx.schoolId, peerId))) {
    throw new ValidationError('This staff member is no longer available to chat');
  }
  const doc = await ChatMessage.create({
    schoolId: ctx.schoolId, roomKey, senderUserId: ctx.userId, senderName: ctx.displayName, senderRole: ctx.role, body,
    ...(attachment ? { attachment } : {}),
    ...(peerId ? { participantIds: [ctx.userId, peerId].sort() } : {}),
    ...(extra.priority ? { priority: extra.priority } : {}),
    ...(extra.actionPath ? { actionPath: extra.actionPath } : {}),
  });
  await markRead(ctx, roomKey);

  // Best-effort in-app notification (bell + push). Ordinary group chatter only
  // bumps the unread badge, to avoid a notification per chat line.
  try {
    const text = previewOf(body, attachment);
    const preview = text.length > 100 ? `${text.slice(0, 100)}…` : text;
    const payload = { roomKey };
    if (peerId) {
      await notificationService.sendToUser({
        recipientUserId: peerId, type: 'message',
        title: extra.priority === 'high' ? `High priority from ${ctx.displayName}` : `New chat from ${ctx.displayName}`,
        body: preview, payload,
        ...(extra.priority === 'high' ? { priority: 'high' as const } : {}),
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
    } else if (memberIds) {
      // Principal-made group: notify its members when leadership posts.
      if (BROADCAST_ROLES.includes(ctx.role)) {
        const group = await ChatGroup.findOne({ _id: groupIdOf(roomKey), schoolId: ctx.schoolId }).select('name').lean() as unknown as { name?: string } | null;
        await Promise.all(memberIds.filter((id) => id !== ctx.userId).map((id) => notificationService.sendToUser({
          recipientUserId: id, type: 'message', title: `${group?.name ?? 'Group'}: ${ctx.displayName}`, body: preview, payload,
        }, ctx)));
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
    const { peerId } = await assertAccess(roomKey, ctx);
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
    const access = await assertAccess(roomKey, ctx);
    const { body } = sendChatSchema.parse(rawInput);
    return deliver(roomKey, access.peerId, body, undefined, ctx, access.memberIds);
  },

  /** Photo / video / audio / document, with an optional caption in `body`. */
  async sendMedia(roomKey: string, rawInput: unknown, file: Express.Multer.File | undefined, ctx: AuthContext) {
    const access = await assertAccess(roomKey, ctx);
    if (!file) throw new ValidationError('No file attached. Send it in a "file" form field.');
    if (file.size > CHAT_MEDIA_MAX_BYTES) throw new ValidationError('File is too large (max 25 MB)');
    const { body } = captionSchema.parse(rawInput ?? {});
    const mimeType = file.mimetype || 'application/octet-stream';
    const fileId = await saveImage(file.buffer, { schoolId: ctx.schoolId, contentType: mimeType }, CHAT_MEDIA_BUCKET);
    // multer decodes multipart filenames as latin1; re-read them as UTF-8 so Hindi etc. names survive.
    const name = (Buffer.from(file.originalname || 'file', 'latin1').toString('utf8') || 'file').slice(0, 255);
    try {
      return await deliver(roomKey, access.peerId, body, { fileId, name, mimeType, size: file.size, kind: kindOf(mimeType) }, ctx, access.memberIds);
    } catch (err) {
      await deleteImage(fileId, CHAT_MEDIA_BUCKET);
      throw err;
    }
  },

  /** Streams an attachment — only to people who can read the chat it was sent in. */
  async getMedia(roomKey: string, fileId: string, ctx: AuthContext) {
    await assertAccess(roomKey, ctx);
    const msg = await ChatMessage.findOne({ schoolId: ctx.schoolId, roomKey, 'attachment.fileId': fileId })
      .select('attachment').lean() as unknown as { attachment?: IChatAttachment } | null;
    if (!msg?.attachment) throw new NotFoundError('Attachment');
    const file = await readImage(fileId, ctx.schoolId, CHAT_MEDIA_BUCKET);
    if (!file) throw new NotFoundError('Attachment');
    return { ...file, name: msg.attachment.name };
  },

  /** WhatsApp-style "Group info": who is in this chat. */
  async listMembers(roomKey: string, ctx: AuthContext) {
    const access = await assertAccess(roomKey, ctx);
    let ids: string[] | null = null; // null = everyone (All Staff)
    let createdBy: string | undefined;
    let meta: { name: string; description?: string; createdByName?: string; createdAt?: string } = { name: 'All Staff' };

    if (roomKey.startsWith(GRP_PREFIX)) {
      const group = await loadGroup(roomKey, ctx);
      ids = group.memberIds;
      createdBy = group.createdBy;
      meta = { name: group.name, description: group.description || undefined, createdByName: group.createdByName, createdAt: group.createdAt.toISOString() };
    } else if (roomKey !== GROUP) {
      ids = [ctx.userId, ...(access.peerId ? [access.peerId] : [])];
      meta = { name: 'Chat' };
    }

    const validIds = ids?.filter((id) => /^[a-f0-9]{24}$/i.test(id));
    const people = await User.find({
      schoolId: ctx.schoolId, role: { $in: CHAT_ROLES }, status: 'active',
      ...(validIds ? { _id: { $in: validIds } } : {}),
    }).select('firstName lastName role').sort({ firstName: 1, lastName: 1 }).lean() as unknown as ContactLike[];

    const members = people.map((p) => {
      const id = String(p._id);
      return {
        userId: id, name: fullName(p), role: p.role,
        isAdmin: createdBy ? id === createdBy : GROUP_ADMIN_ROLES.includes(p.role),
        isYou: id === ctx.userId,
      };
    }).sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin) || Number(b.isYou) - Number(a.isYou));

    return { roomKey, ...meta, memberCount: members.length, members, canManage: roomKey.startsWith(GRP_PREFIX) && GROUP_ADMIN_ROLES.includes(ctx.role) };
  },

  async createGroup(rawInput: unknown, ctx: AuthContext) {
    if (!GROUP_ADMIN_ROLES.includes(ctx.role)) throw new ForbiddenError('Only the principal can create groups');
    const { name, description, memberIds } = createGroupSchema.parse(rawInput);
    const valid = await User.find({ _id: { $in: memberIds }, schoolId: ctx.schoolId, role: { $in: CHAT_ROLES }, status: 'active' })
      .select('_id').lean() as unknown as { _id: unknown }[];
    const members = [...new Set([ctx.userId, ...valid.map((u) => String(u._id))])];
    if (members.length < 2) throw new ValidationError('Add at least one other staff member');
    const group = await ChatGroup.create({
      schoolId: ctx.schoolId, name, description, memberIds: members, createdBy: ctx.userId, createdByName: ctx.displayName,
    });
    return { roomKey: `${GRP_PREFIX}${String(group._id)}`, name: group.name, description: group.description, memberCount: members.length };
  },

  async updateGroup(roomKey: string, rawInput: unknown, ctx: AuthContext) {
    if (!GROUP_ADMIN_ROLES.includes(ctx.role)) throw new ForbiddenError('Only the principal can change groups');
    const group = await loadGroup(roomKey, ctx);
    const input = updateGroupSchema.parse(rawInput);
    if (input.name !== undefined) group.name = input.name;
    if (input.description !== undefined) group.description = input.description;
    if (input.memberIds) {
      const valid = await User.find({ _id: { $in: input.memberIds }, schoolId: ctx.schoolId, role: { $in: CHAT_ROLES }, status: 'active' })
        .select('_id').lean() as unknown as { _id: unknown }[];
      // The creator always stays in their own group.
      group.memberIds = [...new Set([group.createdBy, ...valid.map((u) => String(u._id))])];
    }
    await group.save();
    return { roomKey, name: group.name, description: group.description, memberCount: group.memberIds.length };
  },

  async deleteGroup(roomKey: string, ctx: AuthContext) {
    if (!GROUP_ADMIN_ROLES.includes(ctx.role)) throw new ForbiddenError('Only the principal can delete groups');
    const group = await loadGroup(roomKey, ctx);
    group.isDeleted = true;
    await group.save();
    return { roomKey, deleted: true };
  },

  /**
   * Leadership → one staff member, in their 1:1 chat, flagged high priority:
   * it shows in the chat like any message and also pops up on the recipient's
   * screen (HighPriorityMessageGate) until they acknowledge it.
   */
  async sendUrgentDirect(recipientUserId: string, body: string, ctx: AuthContext, opts: { actionPath?: string } = {}) {
    if (!GROUP_ADMIN_ROLES.includes(ctx.role)) throw new ForbiddenError('Only the principal can send high-priority messages');
    if (recipientUserId === ctx.userId) throw new ValidationError('Cannot send a message to yourself');
    const text = sendChatSchema.parse({ body }).body;
    return deliver(dmKey(ctx.userId, recipientUserId), recipientUserId, text, undefined, ctx, undefined, {
      priority: 'high', actionPath: opts.actionPath,
    });
  },

  /** High-priority chat messages sent to me in the last 2 days that I haven't acknowledged yet (oldest first). */
  async pendingUrgent(ctx: AuthContext) {
    const since = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const docs = await ChatMessage.find({
      schoolId: ctx.schoolId,
      participantIds: ctx.userId,
      priority: 'high',
      senderUserId: { $ne: ctx.userId },
      'acknowledgedBy.userId': { $ne: ctx.userId },
      createdAt: { $gte: since },
      // A reminder that links to a day's task ("mark 6-A's attendance") is over when that day is:
      // it must not pop up next morning saying "…hasn't been marked yet today".
      $or: [{ actionPath: { $exists: false } }, { createdAt: { $gte: new Date(`${istToday()}T00:00:00+05:30`) } }],
    }).sort({ createdAt: 1 }).limit(10).lean() as unknown as MessageLike[];
    return docs.map(serialize);
  },

  /** Records a staff member's acknowledgement on a Principal/leadership chat message. */
  async acknowledgeMessage(messageId: string, ctx: AuthContext) {
    if (!/^[a-f0-9]{24}$/i.test(messageId)) throw new ValidationError('Invalid message id');
    const msg = await ChatMessage.findOne({ _id: messageId, schoolId: ctx.schoolId });
    if (!msg) throw new NotFoundError('Message');
    await assertAccess(msg.roomKey, ctx);
    const already = (msg.acknowledgedBy ?? []).some((a) => a.userId === ctx.userId);
    if (!already) {
      await ChatMessage.updateOne(
        { _id: messageId, schoolId: ctx.schoolId },
        { $push: { acknowledgedBy: { userId: ctx.userId, name: ctx.displayName, at: new Date() } } },
      );
    }
    const updated = await ChatMessage.findById(messageId).select('acknowledgedBy').lean() as unknown as {
      acknowledgedBy?: { userId: string; name: string; at: Date }[];
    } | null;
    return { messageId, acknowledgedBy: updated?.acknowledgedBy ?? [] };
  },
};
