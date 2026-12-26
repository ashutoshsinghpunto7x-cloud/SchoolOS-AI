// Questions about another day were answered with today's figure. These keep that from coming back.
import { describe, expect, it } from 'vitest';
import { resolveWhen } from './nlu/when';
import { readDayQuestion } from './day-question';
import { limitReply } from './limits';
import { closestNames } from './name-suggest';

const TODAY = '2026-12-26'; // a Saturday
const none = { topic: null, when: null };
const day = (message: string) => { const w = resolveWhen(message, TODAY); return w?.kind === 'day' ? w.date : w; };

describe('which day is meant', () => {
  it.each([
    ['कल कितने बच्चे एब्सेंट थे', '2026-12-25'], ['kal kitne bachche absent the', '2026-12-25'], ['kl kitne nahi aaye', '2026-12-25'], ['yest attendance', '2026-12-25'],
    ['परसों कितने बच्चे अनुपस्थित थे', '2026-12-24'], ['day before yesterday attendance', '2026-12-24'], ['3 din pehle kitne absent the', '2026-12-23'],
    ['कल कितने बच्चे आएंगे', '2026-12-27'], ['20 तारीख को कितने बच्चे एब्सेंट थे', '2026-12-20'], ['attendance on 20 december', '2026-12-20'],
    ['25 दिसंबर की उपस्थिति', '2026-12-25'], ['25/12 attendance', '2026-12-25'], ['last monday attendance', '2026-12-21'],
  ])('%s → %s', (message, date) => expect(day(message)).toBe(date));

  it.each([['पिछले हफ्ते की उपस्थिति', '2026-12-13', '2026-12-19'], ['इस महीने की उपस्थिति', '2026-12-01', '2026-12-26'], ['attendance in november', '2026-11-01', '2026-11-30']])(
    '%s is a period', (message, from, to) => expect(resolveWhen(message, TODAY)).toMatchObject({ kind: 'range', from, to }),
  );

  it('class and section numbers are not dates', () => {
    expect(resolveWhen('class 6A attendance', TODAY)).toBeNull();
    expect(resolveWhen('may I see the attendance', TODAY)).toBeNull();
  });
});

describe('questions about a day', () => {
  const after = { topic: { who: 'students' as const, ask: 'absent' as const, className: null, section: null }, when: { kind: 'day' as const, date: '2026-12-25' } };

  it('reads who and what', () => {
    expect(readDayQuestion('कल कितने टीचर एब्सेंट थे', TODAY, none)).toMatchObject({ who: 'teachers', ask: 'absent' });
    expect(readDayQuestion('कल के अनुपस्थित बच्चों के नाम', TODAY, none)).toMatchObject({ who: 'students', ask: 'names' });
    expect(readDayQuestion('कल लड़कियां कितनी अनुपस्थित थीं', TODAY, none)).toMatchObject({ gender: 'female', ask: 'absent' });
    expect(readDayQuestion('कल किस क्लास की अटेंडेंस नहीं लगी', TODAY, none)).toMatchObject({ ask: 'unmarked' });
    expect(readDayQuestion('कल सुनीता मैम आई थी', TODAY, none)).toMatchObject({ who: 'teachers', person: 'सुनीता' });
  });

  it.each(['और परसों', 'what about the day before yesterday?', 'और टीचर?', 'नाम बताओ', 'and class 7?', 'and last week?'])('%s carries on from the answer before', (message) => {
    expect(readDayQuestion(message, TODAY, after)).toMatchObject({ followUp: true });
  });

  it.each(['today attendance', 'आज कितने बच्चे एब्सेंट है', 'is Riya present yesterday', 'mark Aarav absent', 'कल कौन छुट्टी पर था', 'send yesterday attendance to parents'])(
    '%s is left to the other paths', (message) => expect(readDayQuestion(message, TODAY, none)).toBeNull(),
  );
});

describe('things it cannot do', () => {
  it.each(['transfer salary to Sunita', "change Aarav's marks in maths", 'अक्षय के अंक बदल दो', 'tell me the password of Sunita', 'who will pass the annual exam', 'mausam kaisa hai', 'सब डिलीट कर दो', 'what can\'t you do'])(
    '%s gets a plain answer', (message) => expect(limitReply(message, false)).toBeTruthy(),
  );
  it.each(['change my password', 'mark Aarav Sharma on leave', 'send fee reminder to class 6 parents', 'कल कितनी फीस जमा हुई', 'salary kitni baaki hai', 'open attendance', 'show marks of class 6', 'low stock items'])(
    '%s is not refused', (message) => expect(limitReply(message, false)).toBeNull(),
  );
});

describe('close names', () => {
  const people = ['Akshay Sharma', 'Aarav Sharma', 'Rohan Verma', 'Neha Yadav', 'Imran Qureshi'].map((name) => ({ name }));
  it.each([['Akshy Sharrma', 'Akshay Sharma'], ['Rohaan Varma', 'Rohan Verma'], ['Nehaa Yadhav', 'Neha Yadav'], ['Imraan Kureshi', 'Imran Qureshi']])('%s → %s', (typed, name) => {
    expect(closestNames(typed, people)[0]?.name).toBe(name);
  });
  it('offers nothing for a name nobody is like', () => expect(closestNames('Zzyx Qwop', people)).toEqual([]));
});
