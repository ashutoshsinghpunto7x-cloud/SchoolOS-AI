import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse } from '@schoolos/types';

export interface ChatRoom {
  roomKey: string;
  type: 'group' | 'direct';
  title: string;
  peerUserId?: string;
  peerRole?: string;
  description?: string;
  memberCount?: number;
  /** Principal-created group (server-side, members only). */
  custom?: boolean;
  unreadCount: number;
  lastMessage?: { body: string; senderName: string; senderUserId: string; createdAt: string };
}
export interface ChatContact {
  userId: string;
  name: string;
  role: string;
  roomKey: string;
}
export interface ChatAttachment {
  fileId: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'video' | 'audio' | 'file';
}
export interface ChatAck {
  userId: string;
  name: string;
  at: string;
}

export interface ChatMessageItem {
  _id: string;
  roomKey: string;
  senderUserId: string;
  senderName: string;
  senderRole: string;
  body: string;
  attachment?: ChatAttachment;
  acknowledgedBy?: ChatAck[];
  /** 'high' = leadership message that pops up until acknowledged. */
  priority?: 'high';
  /** In-app page the popup's "Open" button goes to. */
  actionPath?: string;
  createdAt: string;
  /** Client-only: local preview + upload progress for a message still being sent. */
  localUrl?: string;
  progress?: number;
}

async function unwrap<T>(p: Promise<{ data: ApiResponse<T> }>, fallback: T): Promise<T> {
  try {
    const res = await p;
    return res.data.data ?? fallback;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

export interface ChatMember {
  userId: string;
  name: string;
  role: string;
  isAdmin: boolean;
  isYou: boolean;
}
export interface ChatMembersInfo {
  roomKey: string;
  name: string;
  description?: string;
  createdByName?: string;
  createdAt?: string;
  memberCount: number;
  members: ChatMember[];
  canManage: boolean;
}

const roomUrl = (roomKey: string) => `/staff-chat/rooms/${encodeURIComponent(roomKey)}/messages`;

export const staffChatApi = {
  rooms: () =>
    unwrap(apiClient.get<ApiResponse<{ rooms: ChatRoom[]; contacts: ChatContact[]; totalUnread: number }>>('/staff-chat/rooms'), { rooms: [], contacts: [], totalUnread: 0 }),
  unread: () =>
    unwrap(apiClient.get<ApiResponse<{ totalUnread: number; unreadChats: number }>>('/staff-chat/unread'), { totalUnread: 0, unreadChats: 0 }),
  messages: (roomKey: string) =>
    unwrap(apiClient.get<ApiResponse<{ messages: ChatMessageItem[]; hasMore: boolean; peerLastReadAt?: string }>>(roomUrl(roomKey)), { messages: [], hasMore: false }),
  sendMedia: (roomKey: string, file: File, caption: string, onProgress?: (pct: number) => void) => {
    const form = new FormData();
    form.append('file', file);
    if (caption) form.append('body', caption);
    return unwrap(apiClient.post<ApiResponse<ChatMessageItem>>(`/staff-chat/rooms/${encodeURIComponent(roomKey)}/media`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 5 * 60_000,
      onUploadProgress: (e) => { if (e.total && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); },
    }), null as unknown as ChatMessageItem);
  },
  /** Attachments need the auth header, so they're fetched as blobs rather than linked directly. */
  mediaBlob: async (roomKey: string, fileId: string): Promise<Blob> => {
    try {
      const res = await apiClient.get<Blob>(`/staff-chat/rooms/${encodeURIComponent(roomKey)}/media/${fileId}`, { responseType: 'blob', timeout: 5 * 60_000 });
      return res.data;
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
  send: (roomKey: string, body: string) =>
    unwrap(apiClient.post<ApiResponse<ChatMessageItem>>(roomUrl(roomKey), { body }), null as unknown as ChatMessageItem),
  members: (roomKey: string) =>
    unwrap(apiClient.get<ApiResponse<ChatMembersInfo>>(`/staff-chat/rooms/${encodeURIComponent(roomKey)}/members`), null as unknown as ChatMembersInfo),
  createGroup: (payload: { name: string; description: string; memberIds: string[] }) =>
    unwrap(apiClient.post<ApiResponse<{ roomKey: string; name: string }>>('/staff-chat/groups', payload), null as unknown as { roomKey: string; name: string }),
  updateGroup: (roomKey: string, payload: { name?: string; description?: string; memberIds?: string[] }) =>
    unwrap(apiClient.patch<ApiResponse<{ roomKey: string }>>(`/staff-chat/rooms/${encodeURIComponent(roomKey)}/group`, payload), null as unknown as { roomKey: string }),
  deleteGroup: (roomKey: string) =>
    unwrap(apiClient.delete<ApiResponse<{ roomKey: string }>>(`/staff-chat/rooms/${encodeURIComponent(roomKey)}/group`), null as unknown as { roomKey: string }),
  /** High-priority chat messages I haven't acknowledged yet — polled by HighPriorityMessageGate. */
  pendingUrgent: () =>
    unwrap(apiClient.get<ApiResponse<ChatMessageItem[]>>('/staff-chat/urgent/pending'), [] as ChatMessageItem[]),
  /** Like `acknowledge`, but throws on failure so the popup can say so. */
  async acknowledgeStrict(messageId: string): Promise<void> {
    try {
      await apiClient.post(`/staff-chat/messages/${encodeURIComponent(messageId)}/acknowledge`);
    } catch (err) {
      throw new Error(extractErrorMessage(err));
    }
  },
  acknowledge: (messageId: string) =>
    unwrap(
      apiClient.post<ApiResponse<{ messageId: string; acknowledgedBy: ChatAck[] }>>(
        `/staff-chat/messages/${encodeURIComponent(messageId)}/acknowledge`,
      ),
      { messageId, acknowledgedBy: [] },
    ),
};
