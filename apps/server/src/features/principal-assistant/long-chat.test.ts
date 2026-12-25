import { describe, expect, it } from 'vitest';
import { ConversationState, emptyState, resolveFollowUp } from './conversation-state';
import { readSmallReply, smallReplyText } from './small-replies';
import { normalize } from './nlu/normalize';
import { readSlots } from './nlu/slots';
import { routeLocally } from './nlu/local-router';

const TODAY = '2026-12-25';
const state = (over: Partial<ConversationState>): ConversationState => ({ ...emptyState(), lastUserQuery: 'x', lastAssistantReply: 'y', updatedAt: new Date().toISOString(), ...over });
const pupil = state({ student: { name: 'Aarav Malhotra', className: '6', section: 'A' }, module: 'attendance', intentId: 'STUDENT_LOOKUP', lastUserQuery: 'attendance of Aarav Malhotra' });
const ask = (m: string, s: ConversationState) => resolveFollowUp(m, s, TODAY).message;

describe('short follow-ups in a long chat', () => {
  it('stays with the pupil just discussed', () => {
    for (const m of ['and marks', 'marks', 'aur marks']) expect(ask(m, pupil)).toBe('marks of Aarav Malhotra (class 6A)');
    expect(ask('kitna baaki hai', { ...pupil, module: 'fees' })).toBe('fees of Aarav Malhotra (class 6A)');
  });
  it('asks the same about another person or a class', () => {
    expect(ask('and Krishna Bhatia', pupil)).toBe('attendance of Krishna Bhatia');
    expect(ask('aur class 6 ki', pupil)).toBe('attendance of class 6');
    // The subject named now wins over the one before.
    expect(ask('what about class 7A attendance', { ...pupil, module: 'marks' })).toBe('what about class 7A attendance');
  });
  it('keeps the teacher', () => {
    const t = state({ teacher: { name: 'Rahul Verma' }, module: 'attendance', intentId: 'TEACHER_PROFILE', lastUserQuery: 'is Rahul Verma present today' });
    expect(ask('his timetable', t)).toBe("teacher Rahul Verma's timetable");
    expect(ask('and Priya Nair', t)).toBe('is Priya Nair present today');
    expect(ask('is he on leave', t)).toBe('is teacher Rahul Verma present today');
  });
  it('answers "how many" and "total" about the list just shown', () => {
    const list = state({ intentId: 'FEE_DEFAULTERS', module: 'fees', className: '7', lastUserQuery: 'show fee defaulters of class 7' });
    for (const m of ['how many', 'total amount', 'kitne']) expect(ask(m, list)).toBe('show fee defaulters of class 7');
  });
  it('narrows a list to one class', () => {
    expect(ask('only class 8', state({ intentId: 'ABSENT_STUDENTS_LIST', module: 'attendance', lastUserQuery: 'list of absent students today' }))).toBe('list of absent students today class 8');
  });
  it('keeps the class for "and fees"', () => {
    expect(ask('and fees', state({ className: '7', section: 'B', module: 'attendance' }))).toBe('fee defaulters of class 7B');
  });
  it('leaves a complete question alone', () => {
    for (const m of ['how many students are absent today', 'show fee defaulters of class 8', 'and which exams are next week']) expect(ask(m, pupil)).toBe(m);
  });
});

describe('answers to the assistant itself', () => {
  it.each(['yes', 'haan kar do', 'ok do it', 'confirm', 'approve', 'हाँ', 'send it'])('yes: %s', (m) => expect(readSmallReply(m, true)).toBe('yes'));
  it.each(['no', 'cancel it', 'no leave it', 'rehne do', 'नहीं', 'रहने दो', "don't", 'stop'])('no: %s', (m) => expect(readSmallReply(m, true)).toBe('no'));
  it.each(['repeat that', 'what did you say', 'फिर से बोलो'])('repeat: %s', (m) => expect(readSmallReply(m, false)).toBe('repeat'));
  it.each(['approve Anjali leave', 'cancel the PTM', 'no homework today?', 'yesterday attendance', 'stop the bus route', 'class 6'])('is a request of its own: %s', (m) => expect(readSmallReply(m, true)).toBeNull());
  it('never says something was saved', () => {
    expect(readSmallReply('ok', false)).toBeNull();
    expect(smallReplyText('yes', { cardWaiting: true, lastReply: null }, false)).toMatch(/press Confirm/);
    expect(smallReplyText('yes', { cardWaiting: false, lastReply: null }, false)).toMatch(/Nothing is waiting/);
  });
});

describe('speech written in Hindi letters', () => {
  it.each([
    ['क्लास सिक्स ए की अटेंडेंस बताओ', '6', 'A'], ['कक्षा छह ए की उपस्थिति', '6', 'A'], ['कक्षा सात बी की फीस', '7', 'B'], ['क्लास ६ बी', '6', 'B'], ['कक्षा दो की फीस', '2', null],
  ])('reads the class in "%s"', (m, className, section) => expect(readSlots(normalize(m), TODAY)).toMatchObject({ className, section }));
  it('does not read a letter where there is no class', () => expect(normalize('आज कौन से टीचर नहीं आए').text).not.toMatch(/\ba\b/));
  it('understands English words said in Hindi', () => {
    expect(routeLocally('आज कितने बच्चे अब्सेंट हैं', TODAY).decision?.id).toBe('STUDENT_ABSENT_COUNT');
    expect(routeLocally('सभी पेरेंट्स को व्हाट्सएप भेजो कि कल छुट्टी है', TODAY).decision?.id).toBe('SEND_WHATSAPP_BROADCAST');
  });
});

describe('dates and fees', () => {
  it('knows a date that does not exist, and the year that was said', () => {
    expect(readSlots('holiday on 31 february', TODAY).date).toBeNull();
    expect(readSlots('event on 5 january 2028', TODAY).date).toBe('2028-01-05');
    expect(readSlots('event on 5 january', TODAY).date).toBe('2027-01-05');
  });
  it('answers for the class that was asked about, not the whole school', () => expect(routeLocally('fees of class 7B', TODAY).decision?.id).toBe('FEE_DEFAULTERS'));
});
