// "Give me class six name list" → "Show me names": the reported conversation, through chat() with the
// model switched off, because that is when a lost follow-up used to end in "I'm not sure which record you mean".
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { emptyState, resolveFollowUp, type ConversationState } from './conversation-state';
import { DATA_FIXTURES } from './eval/data-fixtures';

vi.mock('../ai/providers/llm/openai.provider', () => ({
  openaiProvider: { complete: vi.fn().mockRejectedValue(new Error('401')), embed: vi.fn(), isAvailable: () => true }, estimateCost: () => 0,
}));
const store = vi.hoisted(() => ({ state: null as ConversationState | null }));
vi.mock('./conversation-state.store', () => ({
  conversationStateStore: {
    load: vi.fn(async () => store.state ?? emptyState()),
    save: vi.fn(async (_s: string, _u: string, st: ConversationState) => { store.state = st; }),
    clear: vi.fn(),
  },
}));
vi.mock('../audit/audit.service', () => ({ auditService: { log: vi.fn() } }));
vi.mock('../ai/ai.repository', () => ({ aiUsageRepository: { record: vi.fn() } }));

import { principalAssistantService } from './principal-assistant.service';
import { attendanceIntents } from './principal-assistant.intents';
import { feeIntents } from './fees.intents';
import { admissionsIntents } from './admissions.intents';
import { peopleIntents } from './people.intents';
import { renderTemplate } from './reply-templates';
import { readSlots } from './nlu/slots';

const TODAY = '2026-12-24';
const ctx = { userId: 'u1', schoolId: '000000000000000000000001', displayName: 'Principal', role: 'principal' };
const fetched: { id: string; message: string }[] = [];

const roster = (message: string) => {
  const { className, section } = readSlots(message, TODAY);
  const students = [
    ...Array.from({ length: 24 }, (_, i) => ({ name: `Asha ${i + 1}`, section: 'A' })),
    ...Array.from({ length: 20 }, (_, i) => ({ name: `Bina ${i + 1}`, section: 'B' })),
  ].filter((s) => !section || s.section === section);
  const perSection = ['A', 'B'].map((s) => ({ section: s, students: students.filter((x) => x.section === s).length })).filter((s) => s.students);
  return { classFilter: `${className}${section ?? ''}`, strength: students.length, perSection, students };
};

beforeAll(() => {
  mongoose.set('bufferCommands', false);
  for (const intent of [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents]) {
    intent.fetchData = async (_c: unknown, message = '') => {
      fetched.push({ id: intent.id, message });
      return intent.id === 'CLASS_STRENGTH_ROSTER' ? roster(message) : DATA_FIXTURES[intent.id];
    };
  }
});
beforeEach(() => { store.state = null; fetched.length = 0; });

const ask = async (message: string) => (await principalAssistantService.chat({ message }, ctx) as { reply: string }).reply;
const last = () => fetched[fetched.length - 1];

describe('class name lists', () => {
  it('gives the names straight away when a name list is asked for', async () => {
    const r = await ask('Give me class six name list');
    expect(r).toContain('Class 6 has 44 students (A: 24, B: 20).');
    expect(r).toContain('24. Asha 24');
    expect(r).toContain('20. Bina 20');
  });

  it('gives only the count when only the count is asked for', async () => {
    expect(await ask('how many students in class 6')).toBe('Class 6 has 44 students (A: 24, B: 20).');
  });

  it.each([
    'Show me names', 'show me the names', 'names please', 'their names', 'names?', 'give me the list', 'show all names',
    'who are they?', 'give me all student names', 'naam batao', 'sabke naam dikhao', 'नाम बताओ', 'सबके नाम दिखाओ',
  ])('"%s" after a class count lists that class', async (q) => {
    await ask('how many students in class 6');
    const r = await ask(q);
    expect(r).toContain('Asha 1');
    expect(r).toContain('Bina 20');
  });

  it('keeps going: another section, then another class', async () => {
    await ask('Give me class six name list');
    const b = await ask('and section B');
    expect(b).toContain('Class 6B has 20 students');
    expect(b).not.toContain('Asha');
    expect(await ask('what about class 7?')).toContain('Class 7 has 44 students');
    expect(await ask('8A')).toContain('Class 8A has 24 students');
  });
});

describe('names behind other answers', () => {
  it.each([
    ['how many students are absent today', 'ABSENT_STUDENTS_LIST'],
    ['how many teachers are absent today', 'ABSENT_TEACHERS_LIST'],
    ['total fees outstanding', 'FEE_DEFAULTERS'],
    ['fee defaulters of class 7', 'FEE_DEFAULTERS'],
    ['students below 75% attendance', 'LOW_ATTENDANCE_STUDENTS'],
    ['failed students in class 9', 'FAILED_STUDENTS'],
    ['top 5 students of class 8', 'TOP_BOTTOM_STUDENTS'],
  ])('"%s" then "show me names" → %s', async (q, id) => {
    await ask(q);
    await ask('show me names');
    expect(last().id).toBe(id);
    if (/class 7/.test(q)) expect(last().message).toContain('class 7');
  });
});

describe('long lists', () => {
  const many = { absentCount: 30, absentStudents: Array.from({ length: 30 }, (_, i) => ({ name: `Child ${i + 1}`, class: '6', section: 'A' })) };
  it('are shortened at first and complete when asked for', () => {
    expect(renderTemplate('ABSENT_STUDENTS_LIST', many, false, 'absent students')).toContain('and 15 more');
    const full = renderTemplate('ABSENT_STUDENTS_LIST', many, false, 'absent students full list')!;
    expect(full).toContain('Child 30');
    expect(full).not.toContain('more');
  });
});

describe('requests that name their own subject are left alone', () => {
  const state = { ...emptyState(), intentId: 'CLASS_STRENGTH_ROSTER', className: '6', lastUserQuery: 'class 6 name list' };
  it.each(['show teacher names', 'list of absent teachers today', 'show me the holiday list', 'names of bus drivers', 'fee defaulters list'])('%s', (q) => {
    expect(resolveFollowUp(q, state, TODAY).message).toBe(q);
  });
  it('does not guess with nothing to go on', () => {
    expect(resolveFollowUp('show me names', emptyState(), TODAY)).toMatchObject({ message: 'show me names', deterministic: false });
  });
});
