// The principal's assistant has to answer something sensible whatever breaks behind it.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

const llm = vi.hoisted(() => ({ complete: vi.fn(), chat: vi.fn(), embed: vi.fn(), isAvailable: vi.fn(() => false) }));
vi.mock('../ai/providers/llm/openai.provider', () => ({ openaiProvider: llm, estimateCost: () => 0 }));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('../ai/ai.repository', () => ({ aiUsageRepository: { record: vi.fn() } }));
const recorded = vi.hoisted(() => vi.fn());
vi.mock('../../lib/error-events', () => ({ recordErrorEvent: recorded }));

import { principalAssistantService } from './principal-assistant.service';
import { principalAssistantActionService } from './principal-assistant.action.service';
import { timetableMoveActionParamsSchema } from './actions/timetable-move.action';
import { uncheckedLine } from './alerts.data';
import { localiseReply } from './reply-localise';
import { renderTemplate } from './reply-templates';
import { isSameName } from './people.data';
import { leaksInternals } from '../assistant-brain/brain.guard';
import { ForbiddenError, NotFoundError } from '../../middlewares/errorHandler';

const ctx = { userId: 'u1', schoolId: '000000000000000000000001', displayName: 'Principal', role: 'principal' };
const reply = async (message: string) => { const r = await principalAssistantService.chat({ message }, ctx); return (r as { reply?: string }).reply ?? JSON.stringify(r); };

// No database at all: every read throws straight away.
beforeAll(() => { mongoose.set('bufferCommands', false); });
beforeEach(() => { vi.restoreAllMocks(); recorded.mockReset(); llm.isAvailable.mockReturnValue(false); });

describe('nothing reaches the principal as a raw error', () => {
  it.each([
    'how many students are absent today', 'send a notice to all teachers about the meeting tomorrow', 'fees of Aarav Sharma', 'who can substitute for Rahul sir today',
    'move science period from period 2 to period 5', 'remind teachers to mark attendance', 'which books did class 7 lose', 'आज कितने बच्चे अनुपस्थित हैं', '?', '😀',
  ])('%s', async (q) => {
    const text = await reply(q);
    expect(text.trim()).not.toBe('');
    expect(text).not.toMatch(/mongo|buffer|initial connection|undefined|\bnull\b|Error|Expected|received/);
  });

  it('a fault nobody expected is answered in words and still reported', async () => {
    vi.spyOn(principalAssistantService, 'chatOnce').mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'x')"));
    expect(await reply('anything')).toMatch(/couldn't/);
    expect(await reply('आज की फीस बताओ')).toMatch(/[ऀ-ॿ]/);
    expect(recorded).toHaveBeenCalledWith(expect.objectContaining({ code: 'ASSISTANT_RECOVERED', statusCode: 500 }));
  });

  it('answers before the screen gives up, however slow the work is', async () => {
    vi.useFakeTimers();
    vi.spyOn(principalAssistantService, 'chatOnce').mockReturnValue(new Promise(() => {}));
    const waiting = reply('anything');
    await vi.advanceTimersByTimeAsync(46_000);
    vi.useRealTimers();
    expect(await waiting).toMatch(/taking longer/);
  });

  it('says what a person can act on, but never hides a refused permission', async () => {
    const once = vi.spyOn(principalAssistantService, 'chatOnce');
    once.mockRejectedValueOnce(new NotFoundError('No pending leave request'));
    expect(await reply('approve leave')).toMatch(/pending leave request/i);
    once.mockRejectedValueOnce(new ForbiddenError('no'));
    await expect(reply('x')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('cuts a very long dictated message instead of refusing it', async () => {
    const once = vi.spyOn(principalAssistantService, 'chatOnce').mockResolvedValue({ type: 'text', reply: 'ok', lang: 'en' } as never);
    const history = Array.from({ length: 12 }, () => ({ role: 'user', content: 'y'.repeat(4000) }));
    await principalAssistantService.chat({ message: 'x'.repeat(5000), history }, ctx);
    const sent = once.mock.calls[0][0] as { message: string; history: { content: string }[] };
    expect(sent.message).toHaveLength(1000);
    expect(sent.history).toHaveLength(6);
  });
});

describe('a wrong child is never answered for', () => {
  it.each([['Aarav', 'Arav Sharma'], ['Reeya Singh', 'Riya Singh'], ['Preety', 'Preeti Rawat'], ['Pooja', 'Puja Devi'], ['Aarav S', 'Aarav Sharma'], ['sharma aarav', 'Aarav Sharma']])('%s is %s', (typed, name) => {
    expect(isSameName(typed.split(' '), name)).toBe(true);
  });
  it.each([['Sara Khan', 'Shaurya Khan'], ['Rohan', 'Rehan Ali'], ['Riya', 'Priya Nair'], ['Riya', 'Riyansh Gupta'], ['Ansh', 'Reyansh Chauhan'], ['A', 'Aarav Sharma'], ['Aarav Khan', 'Aarav Sharma']])('%s is not %s', (typed, name) => {
    expect(isSameName(typed.split(' '), name)).toBe(false);
  });
});

describe('missing information is never told as good news', () => {
  it('attendance not marked yet is not "0 absent"', () => {
    const none = { studentsPresent: 0, studentsAbsent: 0, studentsTotal: 0, attendanceRate: 0 };
    for (const id of ['STUDENT_ABSENT_COUNT', 'STUDENT_PRESENT_COUNT', 'ATTENDANCE_PERCENTAGE']) expect(renderTemplate(id, none, false)).toMatch(/marked yet/);
    expect(renderTemplate('ABSENT_STUDENTS_LIST', { absentCount: 0, marked: false, classFilter: '8-B', absentStudents: [] }, false)).toBe('No attendance is marked in Class 8-B today.');
    expect(renderTemplate('ABSENT_STUDENTS_LIST', { absentCount: 0, marked: true, classFilter: '8-B', absentStudents: [] }, false)).toMatch(/No students are marked absent/);
  });
  it('names what could not be checked, in both languages', () => {
    const line = uncheckedLine(['leave requests', 'stock']);
    expect(line).toMatch(/leave requests, stock/);
    expect((localiseReply({ type: 'text', reply: line } as { type: 'text'; reply: string }, 'hi')).reply).toMatch(/छुट्टी अनुरोध, स्टॉक/);
  });
});

describe('small traps', () => {
  it('a timetable move without a class asks instead of crashing, and reads an edited "Period 5"', () => {
    const p = timetableMoveActionParamsSchema.parse({ fromPeriod: 'Period 2', toPeriod: 'Period 5' });
    expect([p.fromPeriod, p.toPeriod, p.class]).toEqual([2, 5, '']);
  });
  it('a wrong value in an edited card is explained in words', async () => {
    await expect(principalAssistantActionService.preview({ actionId: 'MOVE_TIMETABLE_PERIOD', params: { fromPeriod: 'lunch' } }, ctx)).rejects.toThrow(/period/i);
  });
  it('a lesson called "The Friendly Mongoose" is a lesson, not a leak', () => {
    expect(leaksInternals('Next: The Friendly Mongoose')).toBe(false);
    expect(leaksInternals('stored in MongoDB')).toBe(true);
  });
});
