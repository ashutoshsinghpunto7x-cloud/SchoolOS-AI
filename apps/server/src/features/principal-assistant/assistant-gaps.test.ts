// Questions and commands that used to fail with the AI service down (or answered the wrong thing).
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { routeLocally } from './nlu/local-router';
import { localActionParams, spokenContent } from './action-local-params';
import { classInfoKind } from './class-info.data';
import { isUnmarkedClassesQuestion, REMIND_THEM } from './unmarked-classes.data';
import { emptyState, resolveFollowUp } from './conversation-state';
import { localiseReply } from './reply-localise';
import { renderTemplate } from './reply-templates';
import { readSlots } from './nlu/slots';

const TODAY = '2026-12-24';
const route = (q: string) => routeLocally(q, TODAY);

describe('routing', () => {
  it('reads "kaksha 6" as class 6', () => {
    const r = route('kaksha 6 me kitne bacche hain');
    expect(r.decision).toEqual({ kind: 'intent', id: 'CLASS_STRENGTH_ROSTER' });
    expect(r.slots.className).toBe('6');
  });
  it.each(['how much collected today', 'who paid today', 'kitna collect hua aaj'])('"%s" is today\'s collection', (q) => {
    expect(route(q).candidates[0]?.id).toBe('FEE_COLLECTION_PERIOD');
  });
  it('a bare student name is a lookup', () => {
    expect(route('show me Aarav Khan').candidates[0]?.id).toBe('STUDENT_LOOKUP');
  });
  it('"what can you do" gets the help text', () => {
    expect(route('what can you do').unsupportedReason).toBe('identity');
  });
  it('boys/girls counts are a class question', () => {
    expect(route('how many boys and girls in class 6').candidates[0]?.id).toBe('CLASS_STRENGTH_ROSTER');
  });
  it('"remind teachers to mark attendance" is the reminder action', () => {
    expect(route('remind teachers to mark attendance').candidates[0]).toMatchObject({ kind: 'action', id: 'REMIND_UNMARKED_ATTENDANCE' });
    expect(route('send fee reminder to class 8 defaulters').candidates[0]?.id).toBe('SEND_FEE_REMINDER');
  });
});

describe('class set-up questions', () => {
  it.each([
    ['class teacher of 7B', 'class_teacher'],
    ['who is the class teacher of class 6', 'class_teacher'],
    ['timetable of class 6A today', 'timetable'],
    ['6A ka time table batao', 'timetable'],
    ['who teaches maths in class 6', 'subject_teacher'],
  ])('%s → %s', (q, kind) => expect(classInfoKind(q, TODAY)).toBe(kind));
  it.each(['was the class teacher of 6A present today', 'open class timetable', 'class teacher', 'assign maths to class 6 period 2'])('leaves "%s" alone', (q) => {
    expect(classInfoKind(q, TODAY)).toBeNull();
  });
});

describe('unmarked classes', () => {
  it.each(['which classes have not marked attendance', 'kis class ki attendance nahi lagi', 'unmarked classes today', 'which sections are yet to mark attendance'])('%s', (q) => {
    expect(isUnmarkedClassesQuestion(q)).toBe(true);
  });
  it.each(["today's attendance", 'mark attendance for 6A', 'teachers attendance not marked'])('not: %s', (q) => {
    expect(isUnmarkedClassesQuestion(q)).toBe(false);
  });
  it.each(['remind them', 'yes remind them', 'Remind them now', 'send reminders', 'remind all'])('"%s" is a reminder follow-up', (q) => {
    expect(REMIND_THEM.test(q)).toBe(true);
  });
  it('a longer request is not', () => expect(REMIND_THEM.test('remind parents about fees')).toBe(false));
});

describe('follow-ups', () => {
  it('"show girls" after a class count lists the girls', () => {
    const state = { ...emptyState(), intentId: 'CLASS_STRENGTH_ROSTER', className: '6', lastUserQuery: 'how many boys and girls in class 6' };
    expect(resolveFollowUp('show girls', state, TODAY).message).toBe('class 6 girls list');
  });
  it('"show names" after follow-ups gives the whole list', () => {
    const state = { ...emptyState(), intentId: 'PENDING_FOLLOWUPS', lastUserQuery: 'enquiries pending follow up' };
    expect(resolveFollowUp('show names', state, TODAY).message).toBe('enquiries pending follow up full list');
  });
});

describe('action fields without the model', () => {
  const notice = z.object({
    audience: z.enum(['teachers', 'all_parents', 'class_parents', 'absent_students_parents']).default('teachers'),
    className: z.string().default(''), section: z.string().default(''),
    title: z.string().min(1).max(120).default('Notice from the Principal'), message: z.string().max(1000).default(''),
  });
  it('reads audience, class and the message', () => {
    expect(localActionParams('send message to class 6 parents that school is closed tomorrow', notice, TODAY)).toMatchObject({
      audience: 'class_parents', className: '6', message: 'School is closed tomorrow', title: 'School is closed tomorrow',
    });
  });
  it('falls back to defaults for what it cannot read', () => {
    expect(localActionParams('send a notice', notice, TODAY)).toEqual(notice.parse({}));
  });
  it('drops a value the schema refuses instead of failing', () => {
    const strict = z.object({ section: z.string().max(1).default(''), message: z.string().max(5).default('') });
    expect(localActionParams('tell 6A parents that the bus is late today', strict, TODAY)).toEqual({ section: 'A', message: '' });
  });
  it('reads a time and an event name', () => {
    const ev = z.object({
      title: z.string().default('School Event'), eventType: z.enum(['holiday', 'ptm', 'examination', 'school_event', 'general']).default('school_event'),
      date: z.string().default(TODAY), startTime: z.string().optional(),
    });
    expect(localActionParams('create event annual day on 10 january at 5pm', ev, TODAY)).toMatchObject({ title: 'Annual Day', date: '2027-01-10', startTime: '17:00' });
    expect(localActionParams('add holiday Lohri on 13 jan', ev, TODAY)).toMatchObject({ title: 'Lohri', eventType: 'holiday' });
    expect(localActionParams('schedule annual day event for 10 january', ev, TODAY).title).toBe('Annual Day');
    expect(localActionParams('create event वार्षिकोत्सव on 10 january', ev, TODAY).title).toBe('वार्षिकोत्सव');
  });
  it('spoken content', () => {
    expect(spokenContent('whatsapp all parents: fees due on friday')).toBe('Fees due on friday');
    expect(spokenContent('tell parents:      """fees due"""')).toBe('Fees due');
    expect(spokenContent('tell parents：   “school is closed”')).toBe('School is closed');
    expect(spokenContent('inform parents कि   "school is closed"')).toBe('School is closed');
    expect(spokenContent('call parents')).toBe('');
  });
});

describe('same name, more than one student', () => {
  const asked = {
    ...emptyState(), intentId: 'STUDENT_LOOKUP', lastUserQuery: 'show me Aarav Khan', student: { name: 'Aarav Khan' },
    lastAssistantReply: 'I found 3 students matching "Aarav Khan". Which one do you mean?',
  };
  it('a class pick answers about that child', () => {
    const r = resolveFollowUp('6A', asked, TODAY);
    expect(r.message).toBe('show me Aarav Khan class 6A');
    expect(route(r.message).candidates[0]?.id).toBe('STUDENT_LOOKUP');
    expect(route(r.message).slots).toMatchObject({ className: '6', section: 'A' });
  });
  it('keeps the topic asked in between', () => {
    expect(resolveFollowUp('6A', { ...asked, module: 'fees' }, TODAY).message).toBe('fees of Aarav Khan class 6A');
  });
  it('"class 6 section A" is read as 6A', () => {
    expect(readSlots('fees of Aarav Khan class 6 section A', TODAY)).toMatchObject({ className: '6', section: 'A' });
  });
  it('"class 6 ka section A" is read as 6A', () => {
    expect(readSlots('fees of Aarav Khan class 6 ka section A', TODAY)).toMatchObject({ className: '6', section: 'A' });
  });
});

describe('class set-up follow-ups', () => {
  it('"and 6A?" asks the same thing about another class', () => {
    const s = { ...emptyState(), lastUserQuery: 'class teacher of 7B', className: '7', section: 'B', lastAssistantReply: 'Vikram Rao is the class teacher of 7B.' };
    expect(resolveFollowUp('and 6A?', s, TODAY).message).toBe('class teacher of class 6A');
  });
});

describe('Hindi for the class and attendance answers', () => {
  const hi = (reply: string) => localiseReply({ type: 'text', reply }, 'hi').reply;
  it.each([
    ['Vikram Rao is the class teacher of 7B.', 'कक्षा 7B के क्लास टीचर Vikram Rao हैं।'],
    ['Class 6A today:', 'कक्षा 6A की समय सारणी (आज):'],
    ['2 classes have not marked attendance today:', 'आज 2 कक्षाओं की हाज़िरी नहीं लगी है:'],
    ['Every class has marked attendance today.', 'आज सभी कक्षाओं की हाज़िरी लग चुकी है।'],
  ])('%s', (en, want) => expect(hi(en)).toBe(want));
  it('"Remind them" chip is sent back in Hindi and still understood', () => {
    const chip = localiseReply({ type: 'text', reply: 'x', quickReplies: ['Remind them'] }, 'hi').quickReplies![0]!;
    expect(REMIND_THEM.test(chip)).toBe(true);
  });
  it.each(['kin kaksha ki hazri nahi lagi', 'किन कक्षाओं की हाजिरी नहीं लगी'])('"%s" is the unmarked-classes question', (q) => {
    expect(isUnmarkedClassesQuestion(q)).toBe(true);
  });
});

describe('who paid today', () => {
  const base = { collectedToday: { amount: 3000, payments: 2 }, collectedThisMonth: { amount: 9000, payments: 5 } };
  it('names the payers', () => {
    const r = renderTemplate('FEE_COLLECTION_PERIOD', { ...base, payersToday: [
      { name: 'Riya Gupta', class: '6', section: 'A', amount: 2000, mode: 'upi' },
      { name: 'Kabir Das', class: '7', section: 'B', amount: 1000, mode: 'cash' },
    ] }, false, 'who paid today')!;
    expect(r).toContain('Paid today');
    expect(r).toContain('Riya Gupta');
    expect(r).toContain('Kabir Das');
  });
  it('says so when nobody paid', () => {
    expect(renderTemplate('FEE_COLLECTION_PERIOD', { ...base, payersToday: [] }, false, 'who paid today')).toMatch(/^Nobody has paid fees today/);
  });
});
