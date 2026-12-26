import { describe, expect, it } from 'vitest';
import { readComparison } from './compare-question';
import { readOverview } from './overview-question';
import { ownDaysFollowUp, writeOwnDays } from './pupil-days.data';
import { subjectPattern } from './subject-name';

const TODAY = '2026-12-26';

describe('how the school or a class is doing in one subject', () => {
  it.each([
    'how is the school doing in maths', 'how is maths going', 'how are we doing in maths', 'maths me school kaisa chal raha hai', 'maths ka haal kaisa hai',
    'गणित में स्कूल कैसा चल रहा है', 'गणित का हाल बताओ', 'गणित में बच्चे कैसे हैं',
  ])('%s', (m) => expect(readOverview(m)).toMatchObject({ className: null, subject: 'Maths' }));
  it.each(['how is 6A doing in science', '6A science me kaisi hai', 'विज्ञान में कक्षा 6A कैसी है'])('%s', (m) => expect(readOverview(m)).toMatchObject({ className: '6', section: 'A', subject: 'Science' }));
  it.each(['how is Riya doing in maths', 'maths teacher kaisa hai', 'computer is not working', 'how is the science lab', 'hindi me jawab do', 'how is 6A doing compared to 7A in maths'])('leaves "%s" alone', (m) => expect(readOverview(m)).toBeNull());
  it('keeps the whole-school form', () => expect(readOverview('how is the school doing')).toMatchObject({ subject: null }));
});

describe('subject names as schools write them', () => {
  it.each([['SST', 'Social Studies'], ['SST', 'S.St'], ['Science', 'Science'], ['Maths', 'Mathematics'], ['Computer', 'Computer Science']])('%s is %s', (a, b) => expect(subjectPattern(a).test(b)).toBe(true));
  it.each([['Science', 'Social Science'], ['Science', 'Computer Science'], ['Hindi', 'English']])('%s is not %s', (a, b) => expect(subjectPattern(a).test(b)).toBe(false));
});

describe("one class's fees in two periods", () => {
  it.each(['6A fees collected this month vs last month', '6A ki fees is mahine vs pichle mahine', 'कक्षा 6A की फीस जमा इस महीने और पिछले महीने की तुलना'])('%s', (m) => {
    const q = readComparison(m, TODAY, {} as never);
    expect(q?.topics[0]).toMatchObject({ kind: 'day', topic: { ask: 'fees', className: '6', section: 'A' } });
  });
});

describe("one pupil's own days", () => {
  const rows = [{ date: '2026-12-01', status: 'absent', note: 'fever' }, { date: '2026-12-02', status: 'present' }, { date: '2026-12-03', status: 'late' }, { date: '2026-12-04', status: 'present' }];
  it('counts late as present and gives the note', () => {
    const t = writeOwnDays('Riya Singh (6-A)', 'this month', rows, false, false);
    expect(t).toContain('75% attendance, came on 3 of 4 marked days');
    expect(t).toContain('1 Dec (fever)');
    expect(t).not.toContain('No reason');
  });
  it('gives the same figures in Hindi', () => expect(writeOwnDays('Riya Singh (6-A)', 'इस महीने', rows, false, true)).toContain('उपस्थिति 75%, 4 में से 3 दिन आए'));
  it('says so when nothing is recorded', () => expect(writeOwnDays('Riya', 'this month', [], false, false)).toContain('no attendance is recorded'));
  const earlier = { student: { name: 'Riya Singh' }, module: 'attendance', lastUserQuery: 'Riya attendance this month' };
  it('carries on from the pupil', () => {
    expect(ownDaysFollowUp('why?', earlier, TODAY)).toBe('Riya attendance this month');
    expect(ownDaysFollowUp('और पिछले हफ़्ते?', earlier, TODAY)).toContain('Riya Singh attendance');
    expect(ownDaysFollowUp('6A attendance last week', earlier, TODAY)).toBeNull();
    expect(ownDaysFollowUp('and last week?', { ...earlier, student: null }, TODAY)).toBeNull();
  });
});
