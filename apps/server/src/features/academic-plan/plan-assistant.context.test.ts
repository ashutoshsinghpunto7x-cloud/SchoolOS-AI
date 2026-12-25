import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IAcademicPlanDay } from './academic-plan.model';

// No test here reaches OpenAI or a database.
const llm = vi.hoisted(() => ({ isAvailable: () => true, complete: vi.fn() }));
const db = vi.hoisted(() => ({ plans: [] as unknown[] }));
vi.mock('../ai/providers/llm/openai.provider', () => ({ openaiProvider: llm }));
vi.mock('../ai/ai-budget', () => ({ aiBudget: { run: (_s: string, f: () => unknown) => f(), limited: () => false } }));
const chain = (rows: () => unknown[]) => { const c: Record<string, unknown> = {}; c.sort = () => c; c.select = () => c; c.lean = async () => rows(); return c; };
vi.mock('./academic-plan.model', () => ({ AcademicPlan: { find: () => chain(() => db.plans) } }));
vi.mock('../users/user.model', () => ({ User: { find: () => chain(() => []) }, UserRole: {} }));
vi.mock('../teachers/teacher.model', () => ({ Teacher: { find: () => chain(() => []) } }));
vi.mock('./plan-ownership.service', () => ({ reassignOrphanedPlans: async () => {}, getTeachingScopes: async () => [], plansFilterForScopes: () => ({}) }));
vi.mock('./academic-plan.service', () => ({ assertTeacherCanManagePlan: async () => {} }));
vi.mock('./academic-plan.repository', () => ({ academicPlanRepository: {} }));
vi.mock('../academic-year/academic-year.service', () => ({ academicYearService: {} }));
vi.mock('../question-bank/chapter.repository', () => ({ chapterRepository: { findAll: async () => [] } }));

import { addDays, datesInText, daysNeeded, describePlan, MAX_DAYS_SHOWN } from './plan-assistant.context';
import { planAssistantService } from './plan-assistant.service';

const TODAY = '2026-12-25';
const CHAPTERS = ['Whole Numbers', 'Fractions', 'Decimals', 'Algebra'];
/** A school year without Sundays, one chapter after another. */
const DAYS: IAcademicPlanDay[] = Array.from({ length: 360 }, (_, i) => addDays('2026-04-01', i))
  .filter((k) => new Date(k).getUTCDay() !== 0)
  .map((k, i, all) => ({
    date: new Date(`${k}T00:00:00Z`), blockType: i % 40 === 39 ? 'buffer' : 'teach', status: k < TODAY && k !== '2026-09-10' ? 'completed' : 'pending',
    ...(i % 40 === 39 ? {} : { chapterName: CHAPTERS[Math.floor((i / all.length) * 4)], topicTitle: `Topic ${i % 5}`, homeWork: `Homework of ${k}`, classWork: 'Solved examples on the board', remarks: 'Check the notebooks.' }),
  }));
const plan = { _id: 'P1', version: 1, class: '6', section: 'A', subject: 'Maths', teacherId: 'T1', days: DAYS, monthlyRows: [{ monthKey: '2026-08', chapterName: 'Fractions', homeWork: 'August work' }] } as never;
const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const need = (message: string, more: Partial<Parameters<typeof daysNeeded>[1]> = {}) => daysNeeded(plan, { message, history: [], ...more }, TODAY, keyOf);
const text = (shown: ReturnType<typeof need>) => describePlan({ plan, teacherName: 'Asha', chapters: [], today: TODAY, dateKeyOf: keyOf, shown });

describe('the dates a teacher names', () => {
  const read = (s: string) => datesInText(s, TODAY, '2026-04-01', '2027-03-26');
  it('are read however they are written, in the school year', () => {
    for (const s of ['move the lesson on 4 January', '4th of January', 'January 4', '4 jan ka homework', '4/1', '04-01-2027', '2027-01-04', '4 जनवरी का पाठ', '४ जनवरी']) expect(read(s).dates, s).toEqual(['2027-01-04']);
    expect(read('what did we do on 10 august').dates).toEqual(['2026-08-10']);
  });
  it('include whole months and "the 15th"', () => {
    expect(read('what is planned in February').months).toEqual(['2027-02']);
    expect(read('agle mahine ka plan').months).toEqual(['2027-01']);
    expect(read('15 tarikh ka lesson').dates).toEqual(['2026-11-15', '2026-12-15', '2027-01-15']);
  });
  it('fill the days in between when a span is asked for', () => {
    expect(read('show 4 January to 8 January').dates).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']);
  });
  it('are not found in ordinary words or impossible dates', () => {
    expect(read('may I change the homework, the marks are done')).toEqual({ dates: [], months: [] });
    expect(read('31 february').dates).toEqual([]);
  });
});

describe('the days the model is shown', () => {
  it('are last week to two weeks after this one when no date is named', () => {
    const shown = need('add homework for tomorrow');
    expect([...shown.days].sort()[0]).toBe('2026-12-14');
    expect([...shown.days].sort().pop()).toBe('2027-01-09');
  });
  it('also hold every date and chapter named now, just before, or in the waiting proposal', () => {
    expect(need('move the lesson on 20 February').has('2027-02-20')).toBe(true);
    expect(need('yes', { history: [{ content: 'Which lesson on Wed 10 Feb?' }] }).has('2027-02-10')).toBe(true);
    expect(need('make it 2', { pendingOperations: [{ type: 'swap_days', fromDate: '2026-06-01', toDate: '2026-06-05' }] }).has('2026-06-05')).toBe(true);
    const fractions = DAYS.filter((d) => d.chapterName === 'Fractions').map((d) => keyOf(d.date));
    expect([...need('when do we finish fractions').days].some((k) => fractions.includes(k))).toBe(true);
  });
  it('hold the first and last lesson of a chapter named, however long ago', () => {
    for (const name of CHAPTERS) {
      const keys = DAYS.filter((d) => d.chapterName === name).map((d) => keyOf(d.date));
      const shown = need(`homework of the first lesson of ${name}`);
      expect([shown.has(keys[0]), shown.has(keys[keys.length - 1])], name).toEqual([true, true]);
    }
  });
  it('never exceed the cap, and keep the named date even then', () => {
    const shown = need('compare april, may in may, june, july, august and 20 February');
    expect(shown.days.size).toBeLessThanOrEqual(MAX_DAYS_SHOWN);
    expect(shown.has('2027-02-20')).toBe(true);
  });
  it('make the text a fraction of the whole plan, with an outline of the rest', () => {
    const all = need('x'); all.add('2026-04-01', '2027-03-31');
    const everything = DAYS.map((d) => JSON.stringify(d)).join('\n').length;
    const short = text(need('add homework for tomorrow'));
    expect(short.length).toBeLessThan(everything / 4);
    expect(short).not.toContain('Homework of 2026-06-01');
    for (const c of CHAPTERS) expect(short).toContain(c);
    expect(short).toMatch(/Due before today and not completed: 1: 2026-09-10/);
    expect(short).toContain('Not listed, but filled in: 2026-08');
  });
});

describe('asking the model', () => {
  const says = (o: object) => ({ content: JSON.stringify({ message: 'ok', options: [], operations: [], ...o }) });
  const ask = (message: string) => planAssistantService.interpret({ message, today: TODAY, tzOffsetMinutes: 0 }, { userId: 'U', schoolId: 'S', role: 'principal', displayName: 'P' } as never);
  const prompt = (n: number) => llm.complete.mock.calls[n][0].systemPrompt as string;
  beforeEach(() => { llm.complete.mockReset(); db.plans = [plan]; });

  it('takes one call when the days shown are enough', async () => {
    llm.complete.mockResolvedValue(says({ action: 'propose', operations: [{ type: 'edit_day', date: '2026-12-26', homeWork: 'Ex 5' }] }));
    expect(await ask('homework for tomorrow is Ex 5')).toMatchObject({ type: 'proposal', changes: [{ before: 'Homework of 2026-12-26', after: 'Ex 5' }] });
    expect(llm.complete).toHaveBeenCalledTimes(1);
  });
  it('shows more days when the model asks for them', async () => {
    llm.complete.mockResolvedValueOnce(says({ action: 'look_up', from: '2026-06-01', to: '2026-06-03' })).mockResolvedValueOnce(says({ action: 'answer', message: 'Found it.' }));
    expect(await ask('what was the homework in the first week after the holidays')).toEqual({ type: 'answer', message: 'Found it.' });
    expect(prompt(0)).not.toContain('Homework of 2026-06-02');
    expect(prompt(1)).toContain('Homework of 2026-06-02');
  });
  it('shows a day before letting it be changed, so nothing written there is lost unseen', async () => {
    const op = { type: 'edit_day', date: '2026-07-01', homeWork: 'New' };
    llm.complete.mockResolvedValue(says({ action: 'propose', operations: [op] }));
    await ask('change the homework of the lesson before the summer test');
    expect(llm.complete).toHaveBeenCalledTimes(2);
    expect(prompt(1)).toContain('Homework of 2026-07-01');
  });
  it('says in Hindi, with a readable date, why the lessons cannot be shifted', async () => {
    db.plans = [{ ...(plan as object), days: DAYS.filter((d) => d.blockType !== 'buffer') }];
    llm.complete.mockResolvedValue(says({ action: 'propose', operations: [{ type: 'postpone', fromDate: '2027-01-06', by: 1 }] }));
    const reply = await ask('6 जनवरी को नहीं पढ़ा पाऊँगा, सब एक पीरियड आगे कर दो');
    expect(reply).toMatchObject({ type: 'clarify', message: expect.stringContaining('बुध 6 जनवरी के बाद कोई पीरियड खाली नहीं है') });
  });
  it('gives up politely instead of looping', async () => {
    llm.complete.mockResolvedValue(says({ action: 'look_up', from: '2026-06-01', to: '2026-06-03' }));
    expect(await ask('hmm')).toMatchObject({ type: 'clarify' });
    expect(llm.complete.mock.calls.length).toBeLessThanOrEqual(3);
    expect(prompt(llm.complete.mock.calls.length - 1)).not.toContain('"look_up"');
  });
});
