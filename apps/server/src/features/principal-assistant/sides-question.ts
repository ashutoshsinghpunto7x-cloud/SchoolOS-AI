// ── Reading a question that sets groups side by side (pure) ─────────────────
// "6A vs 7A attendance", "लड़के और लड़कियों की उपस्थिति", "compare class 6 and 7
// homework this week". One group's figure looks like an answer and is not one.

import { hasQualifiers } from '../assistant-brain/brain.routing';
import { ASKING, COMPARES, JOINS, PERIOD, WHY, resolve, spellOut, topicsOf } from './compare-question';
import { NAMES_WORDS, isOnlyWhatChanged, type DayTopic } from './day-question';
import { normalize } from './nlu/normalize';
import { EXAM_RE, readSlots } from './nlu/slots';
import type { When } from './nlu/when';
import { NOT_A_LOOKUP, type RecordTopic } from './record-question';

export interface Side {
  className: string | null;
  section: string | null;
  gender: 'female' | 'male' | null;
  who: 'students' | 'teachers';
  /** One exam against another: marks only. */
  exam?: string;
}

export type SideTopic =
  | { kind: 'day'; topic: DayTopic }
  | { kind: 'record'; topic: RecordTopic }
  | { kind: 'pending'; topic: { className: string | null; section: string | null } }
  | { kind: 'marks'; exam: string | null; subject: string | null; /** Last school year's exams, not the latest. */ lastYear?: boolean };

export interface SidesQuestion {
  sides: Side[];
  /** Empty when nothing says what to compare: the person is asked. */
  topics: SideTopic[];
  whens: When[];
  /** No day was named, so today, or the last week when today has nothing yet. */
  assumedToday: boolean;
  /** Lists for each side, rather than one figure against another. */
  lists: boolean;
  /** It also asks why, which counting cannot answer. */
  partial: boolean;
}

export interface EarlierSides { sides: { sides: Side[]; topics: SideTopic[]; whens: When[] } | null; topic: SideTopic | null; when: When | null }

const AND = '(?:and|aur|or|ya|या|vs|versus|with|than|se|to|against|&)';
const SECTION = '[a-h]';
const END = String.raw`(?=\s|$)`;
/** "class 6a", "6-a", "lkg", and a bare number that follows on from a class ("class 6 and 7"). */
const CLASS = new RegExp(String.raw`(?<=^|\s)(?:class (\d{1,2})(?:st|nd|rd|th)?(?:[ -]?(${SECTION}))?${END}|(\d{1,2})[ -]?(${SECTION})${END}|(?:class )?(lkg|ukg|nursery)(?: (${SECTION}))?${END}|(?<=(?:${AND}|\d[a-h]?) )(\d{1,2})${END}(?! (?:days?|din|periods?|marks|students|teachers|percent)))`, 'g');
const GIRLS = /\bgirls?\b|\bladki\w*\b|\bfemales?\b|लड़की|लड़कि|छात्राओं|छात्राएं|छात्राएँ/;
const BOYS = /\bboys?\b|\bladk(?:e|a|o|on)\b|\bmales?\b|लड़के|लड़कों|लड़का/;
/** Said about the winner; both figures answer it. */
const WINNER = /(?<![\p{L}\p{M}])(?:which|who|kaun|kis|kisme|kismein|one|si|sa|see|more|less|fewer|higher|lower|highest|lowest|most|least|best|worst|good|sabse|zyada|jyada|kam|achh?[aei]|behtar|ज़्यादा|ज्यादा|बेहतर|सबसे|किसमें|किसमे|सी|सा|of|that|their|between|both|hai|hain|tha|thi|the|rahi|raha|kaisi|kaisa|kya|se|and|aur|or|ya|या|dono|दोनों|me|mein|class|section|classes)(?![\p{L}\p{M}])/gu;

const key = (s: Side) => `${s.className}${s.section}${s.gender}${s.who}`;

/** "6a and b", "section a and b of class 6" → each class in full. */
const fullClasses = (t: string): string => t
  .replace(new RegExp(String.raw`(?<=^|\s)sections? (${SECTION}) ${AND} (?:section )?(${SECTION}) (?:of |in |me )?class (\d{1,2})${END}`, 'g'), 'class $3$1 and class $3$2')
  .replace(new RegExp(String.raw`(?<=^|\s)class (\d{1,2}) (?:ke |ki |of )?sections? (${SECTION}) (${AND}) (?:section )?(${SECTION})${END}`, 'g'), 'class $1$2 $3 class $1$4')
  .replace(new RegExp(String.raw`(?<=^|\s)(\d{1,2})[ -]?(${SECTION}) (${AND}) (${SECTION})${END}`, 'g'), '$1$2 $3 $1$4');

function classesIn(t: string): Side[] {
  const found: Side[] = [];
  for (const m of t.matchAll(CLASS)) {
    const n = m[1] ?? m[3] ?? m[7];
    // A lone number is a class only after one has been named.
    if (m[7] && !found.length) continue;
    if (n && (Number(n) < 1 || Number(n) > 12)) continue;
    const className = n ? String(Number(n)) : m[5] === 'nursery' ? 'Nursery' : m[5].toUpperCase();
    const side: Side = { className, section: (m[2] ?? m[4] ?? m[6])?.toUpperCase() ?? null, gender: null, who: 'students' };
    if (!found.some((s) => key(s) === key(side))) found.push(side);
  }
  return found;
}

/** "UT1 vs UT2", "unit test 1 and 2", "first unit test" → each exam in full. */
const fullExams = (t: string): string => t
  .replace(/\but ?(\d)\b/g, 'unit test $1').replace(/\bpt ?(\d)\b/g, 'periodic test $1')
  .replace(/(?<=^|\s)(?:first|1st|pehl[aei]|pahl[aei]|पहला|पहली|पहले) (unit test|periodic test|term)(?! \d)/g, '$1 1').replace(/(?<=^|\s)(?:second|2nd|doosr[aei]|dusr[aei]|दूसरा|दूसरी|दूसरे) (unit test|periodic test|term)(?! \d)/g, '$1 2')
  .replace(new RegExp(String.raw`\b(unit test|periodic test|term) (\d) (${AND}) (\d)${END}`, 'g'), '$1 $2 $3 $1 $4');

export function readSides(message: string, today: string, earlier: EarlierSides): SidesQuestion | null {
  const raw = message.toLowerCase();
  const t = spellOut(normalize(message.replace(/['’]s\b/g, '')).text);
  if (NOT_A_LOOKUP.test(t) || NOT_A_LOOKUP.test(raw)) return null;
  const compares = COMPARES.test(t);
  const snippets = [...t.matchAll(PERIOD)].map((m) => m[0]).filter((p) => p !== 'may');
  const year = snippets.some((p) => /^(?:last|previous|past) .*(?:year|session)$/.test(p)) ? { lastYear: true } : {};
  const rest = fullExams(fullClasses(t.replace(PERIOD, ' ').replace(/\s+/g, ' ').trim()));

  const classes = classesIn(rest);
  // "Class 6 to 8" is a stretch of classes, not two of them.
  if (!compares && /\bclass \d{1,2} (?:to|se|-) (?:class )?\d{1,2}\b/.test(rest)) return null;
  const both = (GIRLS.test(rest) || GIRLS.test(raw)) && (BOYS.test(rest) || BOYS.test(raw));
  const [only] = classes;
  let sides: Side[] = [];
  if (classes.length > 1) sides = both ? classes.flatMap((c) => (['female', 'male'] as const).map((gender) => ({ ...c, gender }))) : classes;
  else if (both) sides = (['female', 'male'] as const).map((gender) => ({ className: only?.className ?? null, section: only?.section ?? null, gender, who: 'students' }));
  else if (compares && /\bstudents\b/.test(rest) && /\bteachers?\b/.test(rest) && !only) sides = (['students', 'teachers'] as const).map((who) => ({ className: null, section: null, gender: null, who }));

  // "Half yearly vs unit test 1", for the school or one class.
  const exams = [...new Set([...rest.replace(/(?<=^|\s)(\d) (unit|periodic) test/g, '$2 test $1').matchAll(EXAM_RE)].map((m) => m[1].replace(/[\s-]+/g, ' ').trim()))];
  const byExam = exams.length === 2 && classes.length < 2 && !both;
  if (byExam) {
    sides = exams.map((e) => ({ className: only?.className ?? null, section: only?.section ?? null, gender: null, who: 'students', exam: e.replace(/(?<=^|\s)[a-z]/g, (c) => c.toUpperCase()) }));
  }

  const partial = !!t.match(WHY);
  // What is left once the groups, the days and the comparing words are gone is the subject.
  const asksNames = NAMES_WORDS.test(rest) && !compares && !/\b(?:more|less|zyada|kam|better|best|highest|lowest)\b|ज़्यादा|ज्यादा|बेहतर|सबसे/.test(rest);
  const core = rest.replace(CLASS, ' ').replace(/\b(?:girls?|boys?|ladk\w+|females?|males?|students|teachers?)\b|लड़क\S*|लड़क\S*|छात्रा\S*/g, ' ')
    .replace(ASKING, ' ').replace(WHY, ' ').replace(WINNER, ' ').replace(/\s+/g, ' ').trim();
  const bare = !core || isOnlyWhatChanged(core);
  // "How many girls and boys?" asks for their number, whatever was talked about before.
  if (bare && !compares && !byExam && /\b(?:how many|kitne|total|count|strength)\b/.test(rest)) return null;

  const followsOn = !sides.length && !!earlier.sides && !classes.length
    && (bare ? partial || snippets.length > 0 || NAMES_WORDS.test(rest) || compares : JOINS.test(message));
  if (followsOn) sides = earlier.sides!.sides;
  if (sides.length < 2 || sides.length > 6) return null;
  if (hasQualifiers(core)) return null;

  const whens: When[] = [];
  for (const s of snippets) {
    const w = resolve(s.replace(/^the /, ''), today, 'past');
    if (w && !whens.some((x) => JSON.stringify(x) === JSON.stringify(w))) whens.push(w);
  }
  // "6A from 1 to 10 December": the two days are the ends of one stretch.
  if (whens.length > 2 || (whens.length === 2 && !compares && /\b(?:from|to|tak|till|until)\b/.test(t))) return null;

  let topics: SideTopic[] | null;
  const onMarks = /\b(?:marks|results?|exams?|test|scores?|pass|average)\b/.test(core.replace(/\btest\b(?= match)/, ''));
  if (byExam) {
    const slots = readSlots(message, today);
    // Anything left over (a pupil's name, "syllabus", "dates") is not answered by two averages.
    const more = core.replace(EXAM_RE, ' ').replace(/(?<=^|\s)\d (?:unit|periodic) test/g, ' ').replace(/\b(?:marks|results?|exams?|scores?|students|for|whole|entire|school|overall|performance|half|yearly|unit|test)\b/g, ' ');
    const subject = slots.subject?.toLowerCase();
    if (!isOnlyWhatChanged(subject ? more.replace(new RegExp(`(?<![a-z])${subject}(?![a-z])`), ' ') : more)) return null;
    if (/\b(?:upcoming|datesheet|when|kab|top|toppers?|fail\w*|pass)\b/.test(rest)) return null;
    topics = [{ kind: 'marks', exam: null, subject: slots.subject, ...year }];
  } else if (onMarks) {
    const slots = readSlots(message, today);
    if (/\b(?:upcoming|datesheet|when|kab|top|toppers?|fail\w*|pass)\b/.test(rest) || slots.secondExam) return null;
    topics = [{ kind: 'marks', exam: slots.exam, subject: slots.subject, ...year }];
  } else if (bare) {
    const prev = followsOn ? earlier.sides!.topics : earlier.topic ? [earlier.topic] : [];
    if (!prev.length && !compares) return null;
    // "And last year?" after two sides' marks.
    const said = snippets.find((p) => /(?:year|session)$/.test(p));
    topics = said ? prev.map((x): SideTopic => (x.kind === 'marks' ? { kind: 'marks', exam: x.exam, subject: x.subject, ...year } : x)) : prev;
  } else {
    // "homework ka", "attendance": read as if asked about everyone.
    const read = topicsOf(core, today);
    if (!read || read.some((x) => x.kind === 'person')) return null;
    topics = read as SideTopic[];
  }
  // Only what is recorded for a class, or for a pupil, has two sides.
  const byGender = sides.some((s) => s.gender);
  const byRole = sides.some((s) => s.who === 'teachers');
  const has = (x: SideTopic) => (x.kind === 'marks' || x.kind === 'pending' ? !byRole : x.kind === 'record' ? !byGender && !byRole && ['homework', 'enquiries', 'plan'].includes(x.topic.subject)
    : ['summary', 'percent', 'present', 'absent', 'late', 'names', 'present_names', 'payers', 'fees'].includes(x.topic.ask) && !(byRole && ['fees', 'payers'].includes(x.topic.ask)));
  if (!topics.every(has)) return null;

  const wantsNames = asksNames && !topics.some((x) => x.kind === 'marks');
  if (wantsNames) {
    topics = topics.map((x): SideTopic => (x.kind === 'record' ? { ...x, topic: { ...x.topic, ask: 'names' } }
      : x.kind === 'day' ? { ...x, topic: { ...x.topic, ask: ['fees', 'payers'].includes(x.topic.ask) ? 'payers' : x.topic.ask === 'late' ? 'late' : x.topic.ask === 'present' || x.topic.ask === 'present_names' ? 'present_names' : 'names' } } : x));
  }
  return {
    sides, topics, partial, lists: wantsNames,
    whens: whens.length ? whens : followsOn ? earlier.sides!.whens : bare && earlier.when ? [earlier.when] : [{ kind: 'day', date: today }],
    assumedToday: !whens.length && !followsOn && !(bare && earlier.when),
  };
}

/** Two groups set against each other, whether or not it can be answered. */
export function namesTwoSides(message: string): boolean {
  const t = fullClasses(spellOut(normalize(message).text).replace(PERIOD, ' ').replace(/\s+/g, ' '));
  return (COMPARES.test(t) || /\bthan\b/.test(t)) && (classesIn(t).length > 1 || (GIRLS.test(t) && BOYS.test(t)) || new Set(t.match(EXAM_RE)).size > 1);
}
