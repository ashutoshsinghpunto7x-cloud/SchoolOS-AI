import { describe, expect, it } from 'vitest';
import { readComparison } from './compare-question';
import { limitReply } from './limits';
import { readOverview } from './overview-question';
import { readVersus, type EarlierVersus } from './versus-question';

describe('how the school is doing', () => {
  it.each(['How is the school doing?', "how's the school doing today", 'how is our school performing', 'how are things at school', 'is everything ok', 'school kaisa chal raha hai', 'school me sab theek hai kya',
    'school ka haal batao', 'overall school performance', 'school overview', 'give me an overview of the school', 'स्कूल कैसा चल रहा है', 'स्कूल का हाल बताओ', 'स्कूल में सब ठीक है क्या', 'how is the school doing overall'])('%s', (m) => {
    expect(readOverview(m)).toEqual({ className: null, section: null, span: 'usual', subject: null });
  });
  it('takes a class and a span', () => {
    expect(readOverview('how is 6A doing')).toMatchObject({ className: '6', section: 'A' });
    expect(readOverview('how is class 7 doing this month')).toMatchObject({ className: '7', section: null, span: 'month', subject: null });
    expect(readOverview('कक्षा 6A कैसी चल रही है')).toMatchObject({ className: '6', section: 'A' });
    expect(readOverview('how is the school doing this year')).toMatchObject({ span: 'year', subject: null });
  });
  it.each(['how is Riya doing', 'how is Sunita madam doing', 'open school profile', 'is the school open tomorrow', 'attendance summary', 'how many students in school', 'theek hai', 'ok', 'fine',     'how is class 14 doing', 'school ka time kya hai', 'how are you', 'all right'])('leaves "%s" alone', (m) => {
    expect(readOverview(m)).toBeNull();
  });
});

describe("last year's class average", () => {
  const none: EarlierVersus = { versus: null, student: null, module: null };
  const ask = (m: string, e = none) => readVersus(m, '2026-12-26', e);
  it.each(['Riya vs class average last year', "Riya vs last year's class average", 'was Riya above the class average last year', 'Riya marks compared with the class average last year', 'पिछले साल Riya और कक्षा का औसत'])('%s', (m) => {
    expect(ask(m)).toMatchObject({ people: [{ name: { text: 'Riya' } }, { group: true }], topics: [{ kind: 'marks', lastYear: true }] });
  });
  it('is not used for the average against another year', () => {
    const after: EarlierVersus = { versus: null, student: { name: 'Riya Singh', className: '6', section: 'A' }, module: 'marks' };
    for (const m of ['is class average better than last year', 'what was the class average last year', 'class average this year vs last year']) expect(ask(m, after), m).toBeNull();
    expect(ask('was she above the class average last year', after)).toMatchObject({ topics: [{ lastYear: true }] });
  });
  it('follows on with "and last year?"', () => {
    const first = ask('Riya vs class average marks')!;
    const then = ask('and last year?', { ...none, versus: { people: [{ name: 'Riya Singh', className: '6', section: 'A' }, { group: true, name: '6A' }], topics: first.topics, whens: first.whens } });
    expect(then).toMatchObject({ topics: [{ kind: 'marks', lastYear: true }] });
  });
});

describe('why a figure changed', () => {
  it.each(['Why did attendance change this week from last week', 'Why did marks change this year from last year', 'Why did fee collection change this month from last month', 'उपस्थिति इस हफ़्ते पिछले हफ़्ते से क्यों बदली', 'अंक पिछले साल से क्यों बदले'])('%s', (m) => {
    expect(limitReply(m, false)).toBeNull();
    expect(readComparison(m, '2026-12-26', { record: null, day: null, when: null, against: null })).toMatchObject({ partial: true });
  });
  it('still refuses to change them', () => {
    for (const m of ['change Riya marks to 90', 'उपस्थिति बदल दो', 'marks badal do']) expect(limitReply(m, false), m).toContain("can't change");
    expect(readComparison('change the timetable this week', '2026-12-26', { record: null, day: null, when: null, against: null })).toBeNull();
  });
});
