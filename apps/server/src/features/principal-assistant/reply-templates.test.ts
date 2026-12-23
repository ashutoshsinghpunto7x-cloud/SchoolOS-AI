import { describe, it, expect } from 'vitest';
import { formatDeterministicData } from './deterministic-router';
import { renderGeneric, renderTemplate, needsModelWriteUp } from './reply-templates';
import { DATA_FIXTURES } from './eval/data-fixtures';
import { attendanceIntents } from './principal-assistant.intents';
import { feeIntents } from './fees.intents';
import { admissionsIntents } from './admissions.intents';
import { peopleIntents } from './people.intents';

const ALL_IDS = [...attendanceIntents, ...feeIntents, ...admissionsIntents, ...peopleIntents].map((i) => i.id);
// These two are answered by their own builders (briefing.data / alerts.data), never by a template.
const OWN_BUILDER = new Set(['DAILY_BRIEFING', 'ATTENTION_ALERTS']);
const BROKEN = /undefined|\[object Object\]|NaN|\bnull\b|Infinity/;

const reply = (id: string, data: unknown, hindi: boolean) =>
  formatDeterministicData(id as never, data, hindi, '') ?? renderGeneric(id, data, hindi);

describe('zero-token replies', () => {
  it('has a sample result for every data question', () => {
    expect(ALL_IDS.filter((id) => !(id in DATA_FIXTURES))).toEqual([]);
  });

  for (const hindi of [false, true]) {
    for (const id of ALL_IDS.filter((x) => !OWN_BUILDER.has(x))) {
      it(`${id} (${hindi ? 'Hindi' : 'English'}) renders a clean reply without a model`, () => {
        const out = reply(id, DATA_FIXTURES[id], hindi);
        expect(out, 'no reply').toBeTruthy();
        expect(out).not.toMatch(BROKEN);
        expect(out!.length).toBeLessThan(1500);
      });
    }
  }

  it('states the key figures exactly as fetched', () => {
    expect(reply('STUDENT_PRESENT_COUNT', DATA_FIXTURES.STUDENT_PRESENT_COUNT, false)).toBe('412 of 447 students are present today.');
    expect(reply('TOTAL_FEES_OUTSTANDING', DATA_FIXTURES.TOTAL_FEES_OUTSTANDING, false)).toContain('₹12,80,000');
    expect(reply('LOWEST_FEE_COLLECTION_CLASS', DATA_FIXTURES.LOWEST_FEE_COLLECTION_CLASS, false)).toContain('10-B');
    expect(reply('FEE_DEFAULTERS', DATA_FIXTURES.FEE_DEFAULTERS, true)).toMatch(/^कक्षा 7 में 2 छात्रों/);
    expect(reply('TEACHERS_ON_LEAVE', DATA_FIXTURES.TEACHERS_ON_LEAVE, true)).toMatch(/^कल /);
  });

  it('formats money and timestamps in the generic rendering', () => {
    expect(renderGeneric('EXPENSE_SUMMARY', DATA_FIXTURES.EXPENSE_SUMMARY, false)).toContain('₹2,36,000');
    const interviews = renderGeneric('INTERVIEWS_SCHEDULED', DATA_FIXTURES.INTERVIEWS_SCHEDULED, false)!;
    expect(interviews).toContain('26 Dec 2026, 11:00 am');
    expect(interviews).not.toMatch(/T\d{2}:\d{2}/);
  });

  it('keeps every field of a row, not only the first few', () => {
    const syllabus = renderGeneric('SYLLABUS_PROGRESS', DATA_FIXTURES.SYLLABUS_PROGRESS, false)!;
    expect(syllabus).toContain('progress percent 78');
    expect(syllabus).toContain('behind days 4');
  });

  it('says "nothing" plainly for empty results', () => {
    expect(reply('FEE_DEFAULTERS', { defaulterCount: 0, defaulters: [] }, false)).toBe('No students have fees pending.');
    expect(reply('PENDING_LEAVE_REQUESTS', { pendingCount: 0, requests: [] }, false)).toMatch(/No leave requests/);
    expect(reply('BIRTHDAYS_TODAY', { studentBirthdays: [], teacherBirthdays: [] }, true)).toMatch(/जन्मदिन नहीं/);
  });

  it('never throws on a malformed fetch result', () => {
    for (const id of ALL_IDS) {
      expect(() => renderTemplate(id, { unexpected: true }, false)).not.toThrow();
      expect(() => renderGeneric(id, { unexpected: [{ a: 1 }] }, true)).not.toThrow();
    }
  });

  it('sends only reasoning questions to a model', () => {
    expect(needsModelWriteUp('why is class 9B attendance low')).toBe(true);
    expect(needsModelWriteUp('fees kaise sudhar sakte hain')).toBe(true);
    expect(needsModelWriteUp('सुझाव दो')).toBe(true);
    expect(needsModelWriteUp('how many students are present today')).toBe(false);
    expect(needsModelWriteUp('fee defaulters class 7')).toBe(false);
  });
});
