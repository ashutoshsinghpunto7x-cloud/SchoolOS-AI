import { beforeEach, describe, expect, it, vi } from 'vitest';

// Approval cards must never do the opposite of what was said, act on the wrong record, act twice,
// or act on something that changed after it was shown. No database and no AI are used here.

vi.mock('../ai/providers/llm/openai.provider', () => ({ openaiProvider: { isAvailable: () => false, complete: vi.fn() }, estimateCost: () => 0 }));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('../../lib/error-events', () => ({ recordErrorEvent: vi.fn() }));

const saved = vi.hoisted(() => new Map<string, Record<string, unknown>>());
vi.mock('./assistant-confirm.model', () => ({
  AssistantConfirm: {
    create: vi.fn(async (d: { _id: string }) => {
      if (saved.has(d._id)) throw Object.assign(new Error('dup'), { code: 11000 });
      saved.set(d._id, { ...d });
    }),
    findById: (id: string) => ({ lean: async () => saved.get(id) ?? null }),
    findOneAndUpdate: vi.fn(async (q: { _id: string; status: string }, u: { $set: object }) => {
      const row = saved.get(q._id);
      if (row?.status !== q.status) return null;
      Object.assign(row, u.$set);
      return row;
    }),
    updateOne: vi.fn(async (q: { _id: string }, u: { $set: object }) => { Object.assign(saved.get(q._id) ?? {}, u.$set); }),
  },
}));
const createEvent = vi.hoisted(() => vi.fn());
vi.mock('../events/event.service', () => ({ eventService: { createEvent, updateEvent: vi.fn(), updateStatus: vi.fn() } }));

import { z } from 'zod';
import type { AuthContext } from '../../lib/auth-context';
import { principalAssistantActionService as actions } from './principal-assistant.action.service';
import { choose, settle } from './action-choice';
import { dateField, optionalPeriod, optionalTime, wordField, yesNo } from './action-fields';
import { sendToEach, missedNote } from './action-notify';
import { classesNamed, leavesSomeoneOut, readDecision, readReason, saysNotTo } from './action-wording';
import { routeLocally } from './nlu/local-router';
import { localActionParams, readTime, subjectOfRequest } from './action-local-params';
import { reviewLeaveAction, createEventAction, sendNoticeAction } from './actions/office.actions';
import { sendStaffMessageAction } from './actions/staff-message.action';

const ctx = { schoolId: 'S1', userId: 'U1', role: 'principal', displayName: 'P', email: 'p@example.test' } as unknown as AuthContext;
const event = { title: 'Sports', date: '2027-02-01' };
const confirm = (over: Record<string, unknown> = {}) =>
  actions.execute({ actionId: 'CREATE_EVENT', params: event, confirmed: true, requestId: 'card-0001', ...over }, ctx);

beforeEach(() => {
  saved.clear();
  createEvent.mockReset();
  createEvent.mockImplementation(async (d: { title: string }) => ({ _id: 'E1', title: d.title, startDate: new Date('2027-02-01') }));
});

describe('what was decided', () => {
  it.each([
    "don't approve Anjali's leave", 'do not give leave to Anjali', 'Anjali ki leave mat do', 'Anjali ki chutti mat dena', 'Anjali ki leave cancel karo',
    'Anjali ko chutti nahi milegi', 'Anjali ki leave manzoor mat karo', 'अंजलि की छुट्टी मत दो', 'अंजलि की छुट्टी रिजेक्ट कर दो', 'reject the projector purchase', "don't approve the projector purchase",
  ])('is a no: %s', (m) => expect(readDecision(m)).toBe('reject'));
  it.each(["approve Anjali's leave", 'Anjali ki leave approve karo', 'Anjali ko chutti de do', 'अंजलि की छुट्टी मंज़ूर करो', 'अंजलि की लीव अप्रूव कर दो'])('is a yes: %s', (m) => expect(readDecision(m)).toBe('approve'));
  it.each(["Anjali's leave", "don't reject Anjali's leave", 'show the leave requests'])('is not decided, so the card asks: %s', (m) => expect(readDecision(m)).toBe(''));

  it('passes on only a real reason, never the command itself', () => {
    expect(readReason('reject Anjali leave because we have exams')).toBe('We have exams');
    expect(localActionParams('Anjali ki leave manzoor mat karo', reviewLeaveAction.paramsSchema, '2026-12-25')).toMatchObject({ decision: 'reject', reviewNote: '' });
  });
});

describe('requests not to do something, or to leave someone out', () => {
  it.each(["don't send any notice to parents", 'do not send fee reminders', 'notice mat bhejo', 'नोटिस मत भेजो', "don't cancel the PTM"])('does nothing: %s', (m) => expect(saysNotTo(m)).toBe(true));
  it.each(['send a notice to parents: do not send children tomorrow', 'tell teachers that they should not leave early', 'send notice to all teachers that exams start monday'])('is still a request: %s', (m) => expect(saysNotTo(m)).toBe(false));
  it('refuses rather than message the class that was to be left out', async () => {
    expect(leavesSomeoneOut('send a notice to all parents except class 6 that tomorrow is a holiday')).toBe(true);
    await expect(actions.previewForAction('SEND_NOTICE', 'send a notice to all parents except class 6 that tomorrow is a holiday', ctx)).rejects.toThrow(/leave some people out/);
    await expect(actions.previewForAction('SEND_NOTICE', "don't send any notice to parents", ctx)).rejects.toThrow(/won't/);
  });
  it('sees every class that was named', () => expect(classesNamed('send notice to class 6A and 7B parents')).toEqual(['6A', '7B']));
  it('never turns an unread class into every parent', () => {
    const p = (m: string) => localActionParams(m, sendNoticeAction.paramsSchema, '2026-12-25') as { audience: string; className: string };
    expect(p('send a notice to class parents that school is closed')).toMatchObject({ audience: 'class_parents', className: '' });
    expect(p('send a notice to parents of class 99 that school is closed')).toMatchObject({ audience: 'class_parents', className: '' });
    expect(p('send a notice to all parents that class 6 has a trip')).toMatchObject({ audience: 'all_parents', className: '' });
    const card = sendNoticeAction.describePreview({ recipients: 0, students: 0 } as never, sendNoticeAction.paramsSchema.parse({ audience: 'class_parents', message: 'Hi' }) as never);
    expect(card.blocked).toMatch(/which class/i);
  });
});

describe('which record is meant', () => {
  const people = ['Vikram Rao', 'Rahul Verma', 'Rahul Sharma', 'Anjali Sharma'].map((name, i) => ({ id: String(i), name }));
  const find = (typed: string, pick = '') => choose(people, { typed, pick, id: (p) => p.id, name: (p) => p.name, ask: 'Who?', none: `No ${typed}.` });

  it('is certain only of a whole name', () => {
    expect(find('Vikram').one?.name).toBe('Vikram Rao');
    expect(find('Anjali Sharma').one?.name).toBe('Anjali Sharma');
  });
  it('offers a look-alike instead of taking it', () => {
    const r = find('ram');
    expect(r.one).toBeNull();
    expect(r.field?.options?.map((o) => o.label)).toEqual(['Vikram Rao']);
  });
  it('lets the right one be tapped, and forgets the tap once the name is edited', () => {
    const two = find('Rahul');
    expect(two.one).toBeNull();
    const token = two.field!.options![1].value;
    expect(find('Rahul', token).one?.name).toBe('Rahul Sharma');
    expect(find('Vikram', token).one?.name).toBe('Vikram Rao');
  });
  it('tells two requests by one person apart', () => {
    const r = settle([{ id: 'a' }, { id: 'b' }], [], { typed: 'Anjali', pick: '', id: (x) => x.id, name: () => 'Anjali', label: (x) => `Anjali ${x.id}`, ask: '', none: '' });
    expect(r.field?.options).toHaveLength(2);
  });
});

describe('values typed on a card', () => {
  const read = (s: z.ZodTypeAny, v: unknown) => { const r = s.safeParse(v); return r.success ? r.data : 'refused'; };
  it('accepts how people write times and periods, and refuses impossible ones', () => {
    expect(read(optionalTime, '9:30')).toBe('09:30');
    expect(read(optionalTime, '')).toBeUndefined();
    expect(read(optionalTime, '99:99')).toBe('refused');
    expect(read(optionalPeriod, 'Period 4')).toBe(4);
    expect(read(dateField(() => '2026-12-26'), '2027-02-31')).toBe('refused');
    expect(read(dateField(() => '2026-12-26'), '')).toBe('2026-12-26');
  });
  it('reads "false" as no and "Approve" as approve', () => {
    expect(read(yesNo, 'false')).toBe(false);
    expect(read(wordField(['', 'approve', 'reject'], ''), 'Approve')).toBe('approve');
    expect(read(wordField(['', 'approve', 'reject'], ''), 'maybe')).toBe('refused');
  });
  it.each([
    ['at 10:30', '10:30'], ['tomorrow at ten am', '10:00'], ['tomorrow ten thirty', '10:30'], ['half past two', '14:30'], ['4 baje', '16:00'], ['kal subah 9 baje', '09:00'],
    ['कल सुबह दस बजे', '10:00'], ['at 4 p.m.', '16:00'], ['at 25:00', null], ['for class 6 parents', null], ['on 15 january', null],
  ])('reads the time in "%s"', (m, want) => expect(readTime(m)).toBe(want));
  it('finds what a request is about', () => {
    expect(subjectOfRequest("don't approve the projector purchase")).toBe('projector');
    expect(subjectOfRequest('move the PTM to 12 January')).toBe('PTM');
    expect(localActionParams('message Rahul sir to meet me after school', sendStaffMessageAction.paramsSchema, '2026-12-25')).toMatchObject({ recipientName: 'Rahul sir', body: 'Meet me after school' });
  });
  it('explains a wrong value in plain words', async () => {
    await expect(actions.preview({ actionId: 'CREATE_EVENT', params: { ...event, title: 'x'.repeat(3000) } }, ctx)).rejects.toThrow(/title: it is too long/);
    await expect(actions.preview({ actionId: 'CREATE_EVENT', params: { ...event, date: '2027-02-31' } }, ctx)).rejects.toThrow(/does not exist/);
  });
});

describe('Confirm', () => {
  it('pressed twice at once makes one event and gives one answer', async () => {
    const both = await Promise.allSettled([confirm(), confirm()]);
    expect(createEvent).toHaveBeenCalledTimes(1);
    expect(both.filter((r) => r.status === 'fulfilled').length).toBeGreaterThanOrEqual(1);
    const again = await confirm();
    expect(again.summary).toContain('Sports');
    expect(createEvent).toHaveBeenCalledTimes(1);
  });
  it('can be tried again when the first try failed', async () => {
    createEvent.mockRejectedValueOnce(new Error('database away'));
    await expect(confirm()).rejects.toThrow();
    await confirm();
    expect(createEvent).toHaveBeenCalledTimes(2);
  });
  it('does not claim success when a first try never finished', async () => {
    saved.set('S1:U1:card-0001', { status: 'running', startedAt: new Date(Date.now() - 10 * 60_000) });
    await expect(confirm()).rejects.toThrow(/can't tell whether/);
    expect(createEvent).not.toHaveBeenCalled();
  });
  it('saves nothing when the card is out of date', async () => {
    const card = await actions.preview({ actionId: 'CREATE_EVENT', params: event }, ctx);
    await expect(confirm({ params: { ...event, title: 'Other' }, stamp: card.preview.stamp })).rejects.toMatchObject({ code: 'CARD_CHANGED' });
    expect(createEvent).not.toHaveBeenCalled();
    await confirm({ stamp: card.preview.stamp });
    expect(createEvent).toHaveBeenCalledTimes(1);
  });
  it('is refused, with the reason, while the card is blocked', async () => {
    const params = { ...event, endDate: '2027-01-01' };
    expect((await actions.preview({ actionId: 'CREATE_EVENT', params }, ctx)).preview.blocked).toMatch(/before the start/);
    await expect(confirm({ params })).rejects.toThrow(/before the start/);
    expect(createEvent).not.toHaveBeenCalled();
  });
  it('is not available to someone without the permission', async () => {
    await expect(actions.execute({ actionId: 'CREATE_EVENT', params: event, confirmed: true }, { ...ctx, role: 'parent' } as AuthContext)).rejects.toMatchObject({ statusCode: 403 });
  });
  it('says so when a date was not understood', async () => {
    const card = await actions.previewForAction('CREATE_EVENT', 'add holiday on 31 february', ctx);
    expect(card.preview.warnings?.join(' ')).toMatch(/couldn't read a date/);
    expect(createEventAction.id).toBe('CREATE_EVENT');
  });
});

describe('sending to many', () => {
  it('reaches everyone else when one fails, and says how many were missed', async () => {
    const r = await sendToEach([1, 2, 3], async (n) => { if (n === 2) throw new Error('gone'); });
    expect(r).toEqual({ sent: 2, missed: 1 });
    expect(missedNote(r.missed)).toBe(' 1 could not be reached.');
  });
  it('is a failure when nobody was reached', async () => {
    await expect(sendToEach([1], async () => { throw new Error('gone'); })).rejects.toThrow('gone');
  });
});

describe('a half-day request', () => {
  it.each([
    ['Priya ne kal half day maanga hai, school mein kaam zyada hai isliye mana kar do', 'reject'],
    ['Priya ka half day approve karo', 'approve'],
    ['reject half day of Priya, bahut kaam hai', 'reject'],
  ])('%s', (message, decision) => {
    expect(routeLocally(message, '2026-12-25').decision).toEqual({ kind: 'action', id: 'REVIEW_LEAVE_REQUEST' });
    expect(readDecision(message)).toBe(decision);
    expect(localActionParams(message, reviewLeaveAction.paramsSchema, '2026-12-25')).toMatchObject({ teacherName: 'Priya' });
  });
  it('knows "who is covering 8A" is about substitutes, not a student', () => {
    expect(routeLocally('who is covering 8A today', '2026-12-25').decision?.id).toBe('SUBSTITUTIONS_TODAY');
  });
  it('passes on the reason given', () => {
    expect(readReason('Priya ne half day maanga hai, school mein kaam zyada hai isliye mana kar do')).toBe('School mein kaam zyada hai');
    expect(readReason('Priya ki leave reject karo')).toBe('');
  });
  it('leaves real jobs for the front desk alone', () => {
    expect(routeLocally('reception ko kaam do ki visitors ko call kare', '2026-12-25').decision?.id).toBe('ASSIGN_RECEPTION_TASK');
  });
});
