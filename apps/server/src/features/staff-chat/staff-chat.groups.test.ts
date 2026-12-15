import { afterEach, describe, expect, it, vi } from 'vitest';
import { staffChatService } from './staff-chat.service';
import { ChatGroup, ChatMessage } from './staff-chat.model';
import { User } from '../users/user.model';
import type { AuthContext } from '../../lib/auth-context';

const PRINCIPAL = 'a'.repeat(24);
const TEACHER = 'b'.repeat(24);
const OUTSIDER = 'c'.repeat(24);
const GROUP_ID = 'd'.repeat(24);
const ctxFor = (userId: string, role: string) =>
  ({ userId, role, schoolId: 'S1', displayName: role }) as unknown as AuthContext;

const lean = (v: unknown) => ({ select: () => ({ lean: () => Promise.resolve(v), sort: () => ({ lean: () => Promise.resolve(v) }) }), lean: () => Promise.resolve(v) }) as never;

function stubGroup() {
  vi.spyOn(ChatGroup, 'findOne').mockResolvedValue({
    _id: GROUP_ID, name: 'Class 10 teachers', memberIds: [PRINCIPAL, TEACHER], createdBy: PRINCIPAL,
    createdByName: 'Principal', createdAt: new Date('2026-12-01'),
  } as never);
}

afterEach(() => vi.restoreAllMocks());

describe('staff chat groups', () => {
  it('only the principal can create a group', async () => {
    await expect(staffChatService.createGroup({ name: 'X', memberIds: [PRINCIPAL] }, ctxFor(TEACHER, 'teacher')))
      .rejects.toThrow(/Only the principal/);
  });

  it('the creator is always a member', async () => {
    vi.spyOn(User, 'find').mockReturnValue(lean([{ _id: TEACHER }]));
    const create = vi.spyOn(ChatGroup, 'create').mockResolvedValue({ _id: GROUP_ID, name: 'Sports' } as never);
    const res = await staffChatService.createGroup({ name: 'Sports', memberIds: [TEACHER] }, ctxFor(PRINCIPAL, 'principal'));
    expect(create.mock.calls[0][0]).toMatchObject({ memberIds: [PRINCIPAL, TEACHER] });
    expect(res.roomKey).toBe(`grp:${GROUP_ID}`);
  });

  it('members can see the member list; the creator is the group admin', async () => {
    stubGroup();
    vi.spyOn(User, 'find').mockReturnValue(lean([
      { _id: PRINCIPAL, firstName: 'Asha', lastName: 'Rao', role: 'principal' },
      { _id: TEACHER, firstName: 'Ravi', lastName: 'K', role: 'teacher' },
    ]));
    const info = await staffChatService.listMembers(`grp:${GROUP_ID}`, ctxFor(TEACHER, 'teacher'));
    expect(info.memberCount).toBe(2);
    expect(info.canManage).toBe(false);
    expect(info.members.find((m) => m.userId === PRINCIPAL)?.isAdmin).toBe(true);
  });

  it('non-members cannot read the group', async () => {
    stubGroup();
    await expect(staffChatService.listMembers(`grp:${GROUP_ID}`, ctxFor(OUTSIDER, 'teacher'))).rejects.toThrow(/not a member/);
    await expect(staffChatService.sendMessage(`grp:${GROUP_ID}`, { body: 'hi' }, ctxFor(OUTSIDER, 'teacher'))).rejects.toThrow(/not a member/);
    expect(vi.spyOn(ChatMessage, 'create')).not.toHaveBeenCalled();
  });

  it('a teacher cannot change group members', async () => {
    await expect(staffChatService.updateGroup(`grp:${GROUP_ID}`, { memberIds: [TEACHER] }, ctxFor(TEACHER, 'teacher')))
      .rejects.toThrow(/Only the principal/);
  });
});
