// ── "Did you mean…?" ────────────────────────────────────────────────────────
// Names are hard to say to a phone and hard to spell. When nobody matches, offer
// the closest real names to tap. It only ever suggests: nothing is answered
// about a person until one of them is chosen.

import { Student } from '../students/student.model';
import { Teacher } from '../teachers/teacher.model';
import { transliterate } from './nlu/reply-language';

export interface Candidate { name: string; kind: 'student' | 'teacher'; className?: string; section?: string }

const HONORIFIC = /^(?:sir|madam|mam|maam|mrs|mr|ms|miss|ji|सर|मैम|मैडम|जी)$/i;

/** One spelling for the many ways the same sound is written. */
const plain = (w: string): string => (/[ऀ-ॿ]/.test(w) ? transliterate(w) : w.toLowerCase())
  .replace(/[^a-z]/g, '').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j').replace(/ee|y$/g, 'i').replace(/oo/g, 'u')
  .replace(/([bcdgjkpst])h/g, '$1').replace(/(.)\1+/g, '$1');

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const likeness = (a: string, b: string): number => (!a || !b ? 0 : 1 - distance(a, b) / Math.max(a.length, b.length));

/** The closest names, best first. Empty when nothing is near enough to be worth offering. */
export function closestNames<T extends { name: string }>(typed: string, people: T[], limit = 4): T[] {
  const words = typed.split(/\s+/).filter((w) => !HONORIFIC.test(w)).map(plain).filter((w) => w.length > 1);
  if (!words.length) return [];
  return people
    .map((p) => {
      const parts = p.name.split(/\s+/).map(plain).filter(Boolean);
      const each = words.map((w) => Math.max(0, ...parts.map((n) => likeness(w, n))));
      // The first name counts for more: a shared surname alone is not "close".
      const first = likeness(words[0], parts[0] ?? '');
      return { p, score: (each.reduce((a, b) => a + b, 0) / each.length) * 0.7 + first * 0.3 };
    })
    .filter((x) => x.score >= 0.55)
    .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map((x) => x.p);
}

const topicOf = (message: string): string =>
  /\bfees?\b|dues|फीस|फ़ीस/i.test(message) ? 'fees'
    : /time\s?table|period|टाइम/i.test(message) ? 'timetable'
      : /\bmarks?\b|result|अंक/i.test(message) ? 'marks'
        : /attend|present|absent|aaya|aayi|उपस्थि|हाज़िर|आई|आया/i.test(message) ? 'attendance' : '';

/** A question and tappable names, or null when no name is close. */
export async function suggestPeople(schoolId: string, typed: string, message: string, hindi: boolean, only?: 'teacher' | 'student') {
  const [students, teachers] = await Promise.all([
    only === 'teacher' ? [] : Student.find({ schoolId, isDeleted: false }).select('fullName class section').limit(5000).lean<{ fullName: string; class: string; section: string }[]>(),
    only === 'student' ? [] : Teacher.find({ schoolId, isDeleted: false }).select('fullName').limit(1000).lean<{ fullName: string }[]>(),
  ]);
  const people: Candidate[] = [
    ...students.map((s) => ({ name: s.fullName, kind: 'student' as const, className: s.class, section: s.section })),
    ...teachers.map((t) => ({ name: t.fullName, kind: 'teacher' as const })),
  ];
  const spelt = (n: string) => n.split(/\s+/).map(plain).join(' ');
  // Somebody does have exactly this name, so it must not say that nobody does.
  const exact = people.filter((p) => spelt(p.name) === spelt(typed)).slice(0, 4);
  const near = exact.length ? exact : closestNames(typed, people);
  if (!near.length) return null;
  const topic = topicOf(message);
  return {
    question: exact.length ? (hindi ? `${near[0].name} के बारे में क्या जानना है?` : `What would you like to know about ${near[0].name}?`) : hindi ? `"${typed}" नाम का कोई नहीं मिला। क्या आप इनमें से किसी की बात कर रहे हैं?` : `No one called "${typed}". Did you mean one of these?`,
    options: near.map((p) => (p.kind === 'student'
      ? `${p.name} class ${p.className}${p.section ?? ''}${topic && topic !== 'timetable' ? ` ${topic}` : ''}`
      : `${p.name} sir ${topic === 'timetable' || topic === 'attendance' ? topic : 'profile'}`)),
  };
}
