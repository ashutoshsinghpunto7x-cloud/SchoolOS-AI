// "I can only show today's" for visitors, homework and birthdays, and "नाम?" listing the wrong people.
import { describe, expect, it } from 'vitest';
import { askBack, splitQuestion } from './ask-back';
import { readDayQuestion } from './day-question';
import { readRecordQuestion, type EarlierRecord } from './record-question';

const TODAY = '2026-12-26'; // a Saturday
const none: EarlierRecord = { record: null, when: null };
const day = (date: string) => ({ kind: 'day' as const, date });

describe('records of any day', () => {
  it.each([
    ['कल कितने विज़िटर आए थे', 'visitors', '2026-12-25'], ['कल मिलने कौन आया था', 'visitors', '2026-12-25'], ['which visitors came on 20 december', 'visitors', '2026-12-20'],
    ['कल क्या होमवर्क दिया', 'homework', '2026-12-25'], ['परसों का होमवर्क', 'homework', '2026-12-24'], ['homework due tomorrow', 'homework', '2026-12-27'],
    ['कल किसका जन्मदिन है', 'birthdays', '2026-12-27'], ['कल किसका जन्मदिन था', 'birthdays', '2026-12-25'], ['whose birthday was yesterday', 'birthdays', '2026-12-25'],
    ['kal kitna kharcha hua', 'expenses', '2026-12-25'], ['कल कितनी पूछताछ आई', 'enquiries', '2026-12-25'], ['कल कौन छुट्टी पर था', 'leave', '2026-12-25'],
    ['kal kaun chutti par hai', 'leave', '2026-12-27'], ['कल कोई कार्यक्रम है', 'events', '2026-12-27'], ['कल छुट्टी है क्या', 'events', '2026-12-27'],
  ])('%s → %s on %s', (message, subject, date) => {
    expect(readRecordQuestion(message, TODAY, none)).toMatchObject({ subject, when: day(date) });
  });

  it.each([['last month expenses', '2026-11-01', '2026-11-30'], ['इस हफ्ते किसका जन्मदिन है', '2026-12-21', '2026-12-27'], ['next week events', '2026-12-28', '2027-01-03'], ['जनवरी में किसका जन्मदिन है', '2027-01-01', '2027-01-31'], ['visitors last week', '2026-12-13', '2026-12-19']])(
    '%s is a period', (message, from, to) => expect(readRecordQuestion(message, TODAY, none)?.when).toMatchObject({ from, to }),
  );

  it.each(['send homework to parents', 'add holiday tomorrow', 'visitor log kholo', 'approve leave of Rahul', 'कल कितने बच्चे आए', 'kal chutti chahiye'])('%s is left to the other paths', (message) => {
    expect(readRecordQuestion(message, TODAY, none)).toBeNull();
  });

  const visitors = readRecordQuestion('कल कितने विज़िटर आए थे', TODAY, none)!;
  const after: EarlierRecord = { record: visitors, when: visitors.when };
  it('carries on from the answer before', () => {
    expect(readRecordQuestion('नाम?', TODAY, after)).toMatchObject({ subject: 'visitors', ask: 'names', when: day('2026-12-25') });
    expect(readRecordQuestion('और परसों', TODAY, after)).toMatchObject({ subject: 'visitors', when: day('2026-12-24') });
    expect(readRecordQuestion('और होमवर्क?', TODAY, after)).toMatchObject({ subject: 'homework', when: day('2026-12-25') });
    expect(readDayQuestion('और टीचर?', TODAY, { topic: null, when: visitors.when })).toMatchObject({ who: 'teachers', when: day('2026-12-25') });
  });
});

describe('the names behind an answer', () => {
  it.each([['fees', 'payers'], ['late', 'late'], ['present', 'present_names'], ['absent', 'names'], ['summary', 'names']] as const)('after %s: %s', (ask, names) => {
    expect(readDayQuestion('नाम?', TODAY, { topic: { who: 'teachers', ask, className: null, section: null }, when: day('2026-12-25') })?.ask).toBe(names);
  });
});

describe('asking back', () => {
  it.each(['कल कौन आया था', 'कल कौन नहीं आया', 'कल का बताओ', 'who came yesterday', 'what about yesterday', 'who is absent today'])('%s gets options', (message) => {
    const doubt = askBack(message, TODAY, /[ऀ-ॿ]/.test(message))!;
    expect(doubt.options.length).toBeGreaterThan(1);
    // Every option must itself be clear, or a tap would only ask again.
    for (const option of doubt.options) expect(askBack(option, TODAY, true)).toBeNull();
  });
  it.each(['कल कितने बच्चे आए', 'कल सुनीता मैम आई थी', 'today attendance', 'कल की फीस', 'did Riya come yesterday', 'कल कौन से शिक्षक आए'])('%s is clear enough', (message) => {
    expect(askBack(message, TODAY, true)).toBeNull();
  });
  it('splits two questions, but not "absent or on leave"', () => {
    expect(splitQuestion('कल कितने विज़िटर आए और कितनी फीस जमा हुई', TODAY, true)?.options).toEqual(['कल के विज़िटर', 'कल की फीस जमा']);
    expect(splitQuestion('कल कौन से टीचर एब्सेंट या छुट्टी पर थे', TODAY, true)).toBeNull();
  });
});
