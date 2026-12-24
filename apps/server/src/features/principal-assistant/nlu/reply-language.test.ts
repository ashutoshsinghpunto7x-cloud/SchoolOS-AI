import { describe, it, expect } from 'vitest';
import { detectLanguage, replyLanguage, romaniseEnglish, transliterate, matchName } from './reply-language';
import { localiseReply } from '../reply-localise';

describe('reply language', () => {
  it.each([
    'How many students are absent today', 'Show me the report card for Akshay Sharma', 'Has he paid his fee for this month', 'What is the attendance of class 6A',
    'हाउ मेनी स्टूडेंट्स आर एब्सेंट टुडे', 'शो मी द अटेंडेंस ऑफ क्लास 6A', 'good morning',
  ])('English: %s', (q) => expect(replyLanguage(q)).toBe('en'));

  it.each([
    'आज कितने छात्र अनुपस्थित हैं', 'aaj kitne bachche absent hain', 'Akshay Sharma ki attendance batao', 'kya usne is mahine ki fees di hai',
    'kal kaun chutti par hai', 'chutti ke requests kholo', 'आज कितने स्टूडेंट्स एब्सेंट हैं', 'फीस का सारांश', 'fees kitni jama hui',
  ])('Hindi: %s', (q) => expect(replyLanguage(q)).toBe('hi'));

  it('follows the previous question when the words fit both languages', () => {
    expect(detectLanguage('7 A')).toBeNull();
    expect(replyLanguage('7 A', [{ role: 'user', content: 'Akshay ki fees batao' }, { role: 'assistant', content: 'Which one?' }])).toBe('hi');
    expect(replyLanguage('7 A', [{ role: 'user', content: 'show me the fees of Akshay' }])).toBe('en');
    expect(replyLanguage('7 A')).toBe('en');
  });

  it('switches back as soon as the person does', () => {
    expect(replyLanguage('show me the timetable', [{ role: 'user', content: 'aaj kaun absent hai' }])).toBe('en');
  });

  it('writes English heard as Devanagari in English letters, and leaves Hindi alone', () => {
    expect(romaniseEnglish('हाउ मेनी स्टूडेंट्स आर एब्सेंट टुडे', 'en')).toBe('how many students are absent today');
    expect(romaniseEnglish('आज कितने छात्र अनुपस्थित हैं', 'hi')).toBe('आज कितने छात्र अनुपस्थित हैं');
    expect(romaniseEnglish('पिछले सोमवार को', 'hi')).toBe('पिछले monday को');
  });

  it('matches Devanagari names to the school spelling, never guessing between two', () => {
    expect(transliterate('शर्मा')).toBe('sharma');
    const names = ['akshay', 'sharma', 'aman', 'mohan', 'singh', 'priya', 'rohit', 'verma'];
    expect(matchName('अक्षय', names)).toBe('akshay');
    expect(matchName('मोहन', names)).toBe('mohan');
    expect(matchName('अमन', names)).toBe('aman');
    expect(matchName('सिंह', names)).toBe('singh');
    expect(matchName('वर्मा', names)).toBe('verma');
    expect(matchName('किताब', names)).toBeNull();
    expect(matchName('दीपा', ['dipa', 'deepa', 'dipak'])).toBeNull();
  });
});

describe('localiseReply', () => {
  const hi = (reply: string) => localiseReply({ type: 'text', reply }, 'hi').reply;
  it('leaves English replies untouched', () => {
    const r = localiseReply({ type: 'text', reply: 'Teachers: 3/5 present.', quickReplies: ['Students'] }, 'en');
    expect(r).toEqual({ type: 'text', reply: 'Teachers: 3/5 present.', quickReplies: ['Students'], lang: 'en' });
  });
  it('keeps names and figures exactly', () => {
    expect(hi('Anjali Sharma (class teacher of 6A) was present on Monday, 21 December, checked in at 8:21 am.'))
      .toBe('Anjali Sharma (कक्षा 6A के क्लास टीचर) सोमवार, 21 दिसंबर को उपस्थित थे, 8:21 am पर चेक-इन।');
    expect(hi('No, Akshay Sharma (class 6A) has not paid the December 2026 fee. ₹3,200 is due. ₹1,000 is also outstanding on other fees.'))
      .toBe('नहीं, Akshay Sharma (कक्षा 6A) की दिसंबर 2026 की फीस जमा नहीं हुई है। ₹3,200 बाकी है। दूसरी फीस में ₹1,000 भी बाकी है।');
    expect(hi('Class 6-A: 24 present, 1 absent')).toBe('कक्षा 6-A: 24 उपस्थित, 1 अनुपस्थित');
  });
});
