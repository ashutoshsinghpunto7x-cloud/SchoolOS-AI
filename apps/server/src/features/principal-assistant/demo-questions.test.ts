import { describe, it, expect } from 'vitest';
import { isClassTeacherAttendanceQuestion } from './class-teacher.data';
import { isReportCardRequest } from './report-card.data';
import { readSlots } from './nlu/slots';

const TODAY = '2026-12-24'; // a Thursday

describe('class teacher attendance questions', () => {
  it.each(['Was  the class teacher of 6A present last Monday', 'is class teacher of 7B absent today?', '6A ki class teacher aaj aayi'])('takes "%s"', (m) => {
    expect(isClassTeacherAttendanceQuestion(m)).toBe(true);
  });
  it.each(['who is the class teacher of 6A', 'mark class teacher of 6A absent', 'teacher attendance today'])('leaves "%s" to normal routing', (m) => {
    expect(isClassTeacherAttendanceQuestion(m)).toBe(false);
  });
  it('reads the class and the past Monday', () => {
    expect(readSlots('Was the class teacher of 6A present last Monday', TODAY)).toMatchObject({ className: '6', section: 'A', date: '2026-12-21' });
  });
});

describe('report card requests', () => {
  it('takes a view request and reads only the name', () => {
    const m = 'Show me report card for Akshay Sharma';
    expect(isReportCardRequest(m)).toBe(true);
    expect(readSlots(m, TODAY).nameCandidates.map((n) => n.text)).toEqual(['Akshay Sharma']);
    expect(readSlots('report card of Divya Sharma', TODAY).nameCandidates.map((n) => n.text)).toEqual(['Divya Sharma']);
  });
  it('leaves templates and sending alone', () => {
    expect(isReportCardRequest('open report card templates')).toBe(false);
    expect(isReportCardRequest('send report cards to parents')).toBe(false);
  });
});

it('does not read "regarding" in a rewritten follow-up as part of the name', () => {
  const m = 'Has paid fee for this month — regarding Akshay Sharma (class 6A)';
  expect(readSlots(m, TODAY).nameCandidates.map((n) => n.text)).toEqual(['Akshay Sharma']);
});
