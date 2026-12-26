// ── One pupil against another (pure) ────────────────────────────────────────
// "Riya vs Aman marks", "रिया और अमन में किसकी उपस्थिति ज़्यादा है". Each name is swapped
// for a class, so the rest is read exactly as "6A vs 7A marks" would be: the same
// subjects, periods and follow-ups are understood in both.

import { COMPARES, PERIOD, spellOut, WHY } from './compare-question';
import { isOnlyWhatChanged, type DayTopic } from './day-question';
import { normalize } from './nlu/normalize';
import { readSlots, type NameCandidate } from './nlu/slots';
import { resolveWhen, stripWhen, type When } from './nlu/when';
import { readSides, type SideTopic } from './sides-question';
import { EVERYONE, HIS, unknownName, type PupilRef } from './student-compare';

/** One person: a name as typed, or one already found in an earlier answer. */
export interface VersusName { name: NameCandidate | null; known: PupilRef | null; className: string | null; section: string | null; /** The class's own average rather than a person. */ group?: boolean }

export type VersusTopic =
  | { kind: 'marks'; exam: string | null; subject: string | null; lastYear?: boolean }
  | { kind: 'pending' } | { kind: 'paid' }
  /** Homework given to their class, and how much of it a parent ticked as done. */
  | { kind: 'homework'; subject: string | null }
  | { kind: 'attendance'; ask: 'came' | 'absent' | 'late' };

export interface VersusQuestion {
  people: VersusName[];
  /** Empty when nothing says what to compare: the person is asked. */
  topics: VersusTopic[];
  whens: When[];
  /** No day was named. */
  assumed: boolean;
  partial: boolean;
  /** The question says the first one named is behind, which the marks may not bear out. */
  behind?: boolean;
}

export interface EarlierVersus {
  versus: { people: PupilRef[]; topics: VersusTopic[]; whens: When[] } | null;
  student: PupilRef | null;
  module: string | null;
}

const STAND_INS = ['6A', '7A', '8A', '9A'];
const BETTER = /\b(?:better|best|worse|ahead|behtar|achh?[aei]|zyada|jyada|more|higher)\b|बेहतर|अच्छ|ज़्यादा|ज्यादा|आगे/;
const CLASS_AFTER = String.raw`(?:['’]s)?(?:\s*\(?\s*(?:(?:of|from|in)\s+)?(?:class\s+|कक्षा\s+)?(\d{1,2})\s*-?\s*([a-h])\b\)?|\s*\(?\s*(?:(?:of|from|in)\s+)?(?:class|कक्षा)\s+(\d{1,2})(?!\d)\)?)?`;
const PAID = /\b(?:paid|payments?|collected|deposit\w*|jama|gave|given)\b|जमा|भुगतान/;

/** "the class average", "her classmates", "कक्षा का औसत", "vs class". */
const GROUP = new RegExp([
  String.raw`\b(?:(?:the|his|her|their|its|own|uski|uske|apni) )*class(?: (\d{1,2}) ?-?([a-h])?)?(?:'s| ki| ka| ke| की| का| के)? (?:average|avg|mean|औसत|एवरेज)(?: marks(?= |$))?\b`,
  String.raw`\b(?:average|avg|mean) (?:of|for|in) (?:the |his |her |their )?class(?: (\d{1,2}) ?-?([a-h])?)?\b`,
  String.raw`\b(?:the )?rest of (?:the|his|her|their) class\b`, String.raw`\b(?:the |his |her |their )?class ?mates?\b`, String.raw`\b(?:the )?(?:other|rest of the) (?:students|children|kids)(?: in (?:the|his|her|their) class)?\b`,
  String.raw`(?<=\b(?:vs|versus|with|against|than|to) )(?:the |his |her |their )?(?:whole |entire )?(?:class(?! ?\d)|others)\b`,
  String.raw`(?:कक्षा|क्लास)(?: (\d{1,2}) ?-?([a-h])?)? (?:(?:के|का|की) )?(?:औसत|एवरेज|average)`, 'बाकी (?:बच्चों|छात्रों|क्लास|कक्षा)', 'सहपाठियों',
].join('|'), 'i');
const LOW = /\b(?:behind|lagging|low|lower|weak|weaker|poor|poorly|less|kam|pee?che|pichh?e|kamzor|kamjor|struggling|bad|badly|worse|dropping|failing)\b|पीछे|कमज़ोर|कमजोर|ख़राब|खराब|(?<![\p{L}\p{M}])कम(?![\p{L}\p{M}])/iu;
/** Where somebody stands, once it is known who is being set against whom. */
const STANDING = /\b(?:above|below|behind|ahead(?: of)?|beating|doing|performing|performance|lagging|compares?|stands?|standing|struggling|failing|dropping|weak(?:er)?|poor(?:ly)?|bad(?:ly)?|low|so|pee?che|pichh?e|aage|kamzor|kamjor)\b|पीछे|आगे|ऊपर|नीचे|कमज़ोर|कमजोर|ख़राब|खराब|इतना|इतने|इतनी/gi;

const asSides = (x: VersusTopic): SideTopic => {
  if (x.kind === 'marks') return x;
  if (x.kind === 'pending') return { kind: 'pending', topic: { className: null, section: null } };
  if (x.kind === 'homework') return { kind: 'record', topic: { subject: 'homework', ask: 'summary', className: null, section: null, lesson: x.subject, due: false, people: [] } };
  const ask: DayTopic['ask'] = x.kind === 'paid' ? 'fees' : x.ask === 'came' ? 'summary' : x.ask;
  return { kind: 'day', topic: { who: 'students', ask, className: null, section: null } };
};

function ofPeople(x: SideTopic, plainFees: boolean): VersusTopic[] | null {
  if (x.kind === 'marks') return [x];
  if (x.kind === 'pending') return [{ kind: 'pending' }];
  if (x.kind === 'record') return x.topic.subject === 'homework' && !x.topic.due ? [{ kind: 'homework', subject: x.topic.lesson }] : null;
  if (x.topic.ask === 'fees' || x.topic.ask === 'payers') return plainFees ? [{ kind: 'paid' }, { kind: 'pending' }] : [{ kind: 'paid' }];
  return [{ kind: 'attendance', ask: x.topic.ask === 'absent' || x.topic.ask === 'names' ? 'absent' : x.topic.ask === 'late' ? 'late' : 'came' }];
}

export function readVersus(asked: string, today: string, earlier: EarlierVersus): VersusQuestion | null {
  // "Riya, Aman and Sara" would otherwise read as one long name.
  const spelt = asked.replace(/\s*,\s*(?=[A-Z])/g, ' and ').replace(/\s+/g, ' ');
  const group = GROUP.exec(spelt);
  const message = group ? `${spelt.slice(0, group.index)} with 9A ${spelt.slice(group.index + group[0].length)}` : spelt;
  // "Is the class average better than last year" sets it against a year, not a pupil.
  const heard = spellOut(normalize(asked).text);
  const lastYear = /\b(?:last|previous|past) (?:year|session)\b/.test(heard);
  if (group && lastYear && (/\b(?:this|current) (?:year|session)\b/.test(heard) || /\b(?:than|since|from) (?:the )?(?:last|previous|past) (?:year|session)\b(?!(?: s)? (?:class|average))/.test(heard.replace(/['’]/g, ' ')))) return null;
  const why = !!message.match(WHY) || !!normalize(message).text.match(WHY);
  const compares = COMPARES.test(normalize(message).text);
  const names = [...readSlots(message, today).nameCandidates];
  const refers = HIS.test(message);
  HIS.lastIndex = 0;
  let text = message;
  const people: VersusName[] = [];
  const swap = (name: NameCandidate) => {
    const at = new RegExp(`${name.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${CLASS_AFTER}`, 'i').exec(text);
    if (!at) return;
    people.push({ name, known: null, className: at[1] ?? at[3] ?? null, section: at[2]?.toUpperCase() ?? null });
    text = `${text.slice(0, at.index)} ${STAND_INS[people.length - 1]} ${text.slice(at.index + at[0].length)}`;
  };
  if (names.length > STAND_INS.length - 1) return null;
  names.forEach(swap);
  // "Riya vs zubin": the second name is in nobody's record and in small letters.
  if (!people.length && group && compares && !refers) {
    const other = unknownName(text.replace(/with 9A/, ' '));
    if (other) swap(other);
  }
  if (people.length === 1 && compares && !refers && !group) {
    const other = unknownName(text.replace(STAND_INS[0], ' '));
    if (other) swap(other);
  }
  // "Riya homework this week": one pupil's homework, given and ticked as done.
  if (people.length === 1 && !group && /\bhomework\b/.test(normalize(message).text) && !names[0]?.honorific && !compares) {
    const rest = normalize(stripWhen(text.replace(STAND_INS[0], ' '))).text.replace(/\b(?:homework|home work|done|complete[ds]?|finished|pending|status|did|do|has|have|not|nahi|kiya|kar|karta|karti|liya|is|doing|which|marks?)\b|किया|पूरा|नहीं|कर|लिया|करता|करती/g, ' ');
    const lesson = readSlots(message, today).subject;
    if (isOnlyWhatChanged(lesson ? rest.replace(new RegExp(`\\b${lesson}\\b`, 'i'), ' ') : rest)) {
      const when = resolveWhen(message, today);
      return { people, topics: [{ kind: 'homework', subject: lesson }], whens: [when ?? { kind: 'day', date: today }], assumed: !when, partial: false };
    }
  }
  // "Why was Riya absent yesterday": the day, and the teacher's note if there is one.
  if (people.length === 1 && !group && why && !names[0]?.honorific && /\babsent\b|\b(?:nahi|not|didn'?t) (?:aay[aei]|aaye|come|came)\b|अनुपस्थित|नहीं आ/i.test(`${normalize(message).text} ${message}`)) {
    const when = resolveWhen(message, today);
    if (when) return { people, topics: [{ kind: 'attendance', ask: 'absent' }], whens: [when], assumed: false, partial: true };
  }
  let topicFrom: SideTopic | null = null;
  // "And Aman?" right after Riya and the class average: Aman and the average of Aman's class.
  if (people.length === 1 && !group && earlier.versus?.people.some((p) => p.group) && isOnlyWhatChanged(text.replace(STAND_INS[0], ' '))) {
    return { people: [...people, { name: null, known: null, className: null, section: null, group: true }], topics: earlier.versus.topics, whens: earlier.versus.whens, assumed: false, partial: false };
  }
  const own = (ref: PupilRef): VersusName => ({ name: null, known: ref, className: null, section: null, ...(ref.group ? { group: true } : {}) });
  const fromModule = (): SideTopic | null => (earlier.module === 'marks' ? { kind: 'marks', exam: null, subject: null } : earlier.module === 'fees' ? asSides({ kind: 'pending' })
    : earlier.module === 'attendance' ? asSides({ kind: 'attendance', ask: 'came' }) : null);
  // "Why?", or "why is Riya behind?", right after the two were set side by side.
  const past = earlier.versus;
  if (why && past && !group && people.length < 2 && !readSlots(message, today).className) {
    const known = !people.length || past.people.some((p) => !p.group && p.name.toLowerCase().split(' ').some((w) => people[0].name!.text.toLowerCase().split(' ').includes(w)));
    const rest = text.replace(STAND_INS[0], ' ').replace(HIS, ' ').replace(STANDING, ' ').replace(WHY, ' ').replace(LOW, ' ').replace(/\b(?:more|higher|better|less|gap|difference|there|such|big|much|a|zyada|aisa|marks|attendance)\b|ज़्यादा|ज्यादा|अंतर|फ़र्क|फर्क|ऐसा|क्यों/gi, ' ');
    HIS.lastIndex = 0;
    if (known && isOnlyWhatChanged(rest) && !/\b(?:marks|attendance)\b|अंक|उपस्थिति/i.test(message)) return { people: past.people.map(own), topics: past.topics, whens: past.whens, assumed: false, partial: true, ...(people.length && LOW.test(message) && past.people[0].name.toLowerCase().includes(people[0].name!.text.toLowerCase()) ? { behind: true } : {}) };
  }
  // "Why is Riya behind?" names nobody to be behind: it is measured against the class.
  const lagging = why && !group && LOW.test(message) && !/\bthan\b|मुकाबल|\b(?:vs|versus)\b/i.test(message) && (normalize(message).text.match(PERIOD) ?? []).length < 2;
  if (!people.length && earlier.student && !(past && !group) && (group || lagging) && !(group && lastYear && !refers && !compares) && (refers || ['marks', 'attendance', 'fees'].includes(earlier.module ?? '')) && !names.length) {
    people.push(own(earlier.student));
    text = `6A ${text.replace(HIS, ' ')}`;
    HIS.lastIndex = 0;
    topicFrom = fromModule();
  }
  if (people.length && (group || (lagging && people.length === 1))) {
    const at = group?.slice(1).filter(Boolean) ?? [];
    people.push({ name: null, known: null, className: at[0] ?? null, section: at[1]?.toUpperCase() ?? null, group: true });
    text = group ? text : `${text} with 9A`;
    topicFrom ??= { kind: 'marks', exam: null, subject: null };
  }
  if (people.length > 1) text = text.replace(STANDING, ' ');
  // "Compare her with Aman", or "compare with Aman" right after an answer about Riya.
  if (people.length === 1 && compares && earlier.student) {
    const rest = text.replace(STAND_INS[0], ' ').replace(HIS, ' ');
    HIS.lastIndex = 0;
    if (refers || /\b(?:with|against|to|se|vs)\b|से/i.test(rest)) {
      people.unshift(own(earlier.student));
      text = `6A vs 7A ${rest.replace(/\b(?:with|against|to|se|vs|and)\b|से/gi, ' ')} compare`;
      topicFrom = fromModule();
    }
  }

  const before = earlier.versus;
  // A class, or everyone, is a new question and not about the same two people.
  const carries = !people.length && !group && !!before && !readSlots(message, today).className && !EVERYONE.test(message);
  if (people.length < 2 && !carries) return null;
  // "Riya vs Aman in class 6A": the one class named holds for both, if it can.
  const classes = people.filter((p) => p.className && !p.group);
  if (classes.length === 1) for (const p of people) if (!p.known && !p.group) { p.className = classes[0].className; p.section = classes[0].section; }

  const spoken = `${normalize(message).text} ${message.toLowerCase()}`;
  const plainFees = !PAID.test(spoken);
  const context = {
    sides: before && carries ? { sides: before.people.map((_p, i) => ({ className: String(6 + i), section: 'A', gender: null, who: 'students' as const })), topics: before.topics.map(asSides), whens: before.whens } : null,
    topic: topicFrom, when: null,
  };
  const { subject, exam } = readSlots(message, today);
  const read = (t: string) => readSides(t, today, context);
  let q = read(text);
  // "Is Riya better than Aman in maths" says neither "marks" nor "compare".
  if (!q && !carries && (compares || group || lagging || BETTER.test(spoken))) q = (subject || exam ? read(`${text} marks`) : null) ?? read(`compare ${text}`);
  if (!q || q.sides.length !== (carries ? before!.people.length : people.length) || q.sides.some((s) => s.gender || s.exam || s.who !== 'students')) return null;
  if (carries && q.lists) return null;

  const topics: VersusTopic[] = [];
  for (const x of q.topics) {
    const mine = ofPeople(x, plainFees && /\bfees?\b|फीस|फ़ीस/.test(spoken));
    if (!mine) return null;
    for (const m of mine) if (!topics.some((y) => JSON.stringify(y) === JSON.stringify(m))) topics.push(m);
  }
  // "Why is Riya behind Aman" is about marks unless it says otherwise.
  if (why && !topics.length) topics.push({ kind: 'marks', exam: null, subject: null });
  // Marks and pending fees have no period of their own to hand on.
  const undated = carries && before!.topics.every((x) => x.kind === 'marks' || x.kind === 'pending') && JSON.stringify(q.whens) === JSON.stringify(before!.whens);
  return {
    people: carries ? before!.people.map(own) : people,
    topics, whens: q.whens, assumed: q.assumedToday || undated, partial: q.partial || why, ...(why && LOW.test(message) && !/\bthan\b/i.test(message) ? { behind: true } : {}),
  };
}

/** Somebody is set against something no answer here covers ("Riya vs the class average"). */
export const comparesPeople = (message: string, today: string): boolean =>
  readSlots(message, today).nameCandidates.length > 0 && COMPARES.test(normalize(message).text);
