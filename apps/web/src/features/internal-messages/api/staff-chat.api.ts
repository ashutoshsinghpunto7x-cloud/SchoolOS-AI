import { apiClient, extractErrorMessage } from '@/services/api';
import type { ApiResponse } from '@schoolos/types';

export interface ChatRoom {
  roomKey: string;
  type: 'group' | 'direct';
  title: string;
  peerUserId?: string;
  peerRole?: string;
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
  acknowledge: (messageId: string) =>
    unwrap(
      apiClient.post<ApiResponse<{ messageId: string; acknowledgedBy: ChatAck[] }>>(
        `/staff-chat/messages/${encodeURIComponent(messageId)}/acknowledge`,
      ),
      { messageId, acknowledgedBy: [] },
    ),
};
