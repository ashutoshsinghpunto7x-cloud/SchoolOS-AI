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
export interface ChatMessageItem {
  _id: string;
  roomKey: string;
  senderUserId: string;
  senderName: string;
  senderRole: string;
  body: string;
  createdAt: string;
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
  send: (roomKey: string, body: string) =>
    unwrap(apiClient.post<ApiResponse<ChatMessageItem>>(roomUrl(roomKey), { body }), null as unknown as ChatMessageItem),
};
