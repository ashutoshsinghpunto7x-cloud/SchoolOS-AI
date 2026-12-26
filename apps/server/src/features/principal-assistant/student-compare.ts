// ── One pupil's two sides (pure) ────────────────────────────────────────────
// "Riya's pending fees this month vs last month", "रिया के हाफ ईयरली और यूनिट टेस्ट 1
// के अंक". The name is taken out and the rest is read like the whole-school question,
// so a period or an exam is understood in the same way in both.

import { ASKING, readComparison, COMPARES, PERIOD, WHY } from './compare-question';
import { isOnlyWhatChanged } from './day-question';
import { normalize } from './nlu/normalize';
import { detectConcepts } from './nlu/concepts';
import { readSlots, type NameCandidate } from './nlu/slots';
import { VOCAB } from './nlu/vocab';
import type { When } from './nlu/when';
import { readSides } from './sides-question';

/** `group`: the average of the class, not a person. */
export interface PupilRef { group?: boolean; name: string; className?: string; section?: string }

export type PupilAsk =
  /** `exams` is null for "compared with the last exam": the two latest ones with marks. */
  | { kind: 'marks'; exams: [string, string] | null; /** "dropped in half yearly": set against the exam before it. */ into?: string; subject: string | null }
  | { kind: 'fees'; paid: boolean; pending: boolean; now: When; before: When; trimmed: boolean };

export interface PupilQuestion {
  /** As typed, to be looked up; null when `known` carries on from the answer before. */
  name: NameCandidate | null;
  known: PupilRef | null;
  className: string | null;
  section: string | null;
  ask: PupilAsk;
  /** It also asks why, which counting cannot answer. */
  partial: boolean;
}

export interface EarlierPupil {
  student: PupilRef | null;
  module: string | null;
  /** Set when the last answer was itself one pupil's comparison. */
  ask: PupilAsk | null;
}

/** Asked about everyone, or a full question of its own: not a follow-up about the pupil. */
export const EVERYONE = /\b(?:overall|whole|entire|school|students|all|everyone|total|sab|sabhi|pure|poore)\b|स्कूल|विद्यालय|छात्रों|सभी|सबकी|पूरे|कुल/i;
const OWN_TOPIC = /\bfees?\b|\b(?:pending|dues?|outstanding|defaulters?|collected|collection)\b|फीस|फ़ीस|बाकी|बकाया/i;
export const HIS = /(?<![\p{L}\p{M}])(?:his|hers?|him|he|she|(?:this|that) student(?:'s)?|us(?:ka|ki|ke|ko)|is(?:ka|ki|ke|ko)|उसका|उसकी|उसके|उसको|इसका|इसकी|इसके|इसको)(?![\p{L}\p{M}])/giu;
const LAST_EXAM = /\b(?:last|previous|earlier|pichh?l[aeio]+) (?:(?:two|2|do|दो|both) )?(?:exams?|tests?)\b|\b(?:last|previous) (?:two|2|do|दो) (?:results?|marks)\b/;
const BETTER = /\b(?:improv\w*|better|worse|increas\w*|decreas\w*|dropped|badh\w*|ghat\w*|since|than)\b|सुधार|सुधर|बेहतर|बढ़|बढ़|घट/;
const CLASS_WORDS = /(?:\bclass|कक्षा|क्लास)\s*\d{1,2}(?:\s*-?\s*[a-h]\b)?|\b\d{1,2}-?[a-h]\b/gi;
/** Words that say "everyone", or belong to the question, and are not in the vocabulary. */
const NOT_NAMES = /^(?:others?|rest|everybody|everyone|classmates?|friends?|toppers?|average|mean|top|more|less|higher|lower|fewer|greater|bigger|smaller|overall|whole|entire|complete|combined|altogether|currently|versus|vs|than|from|into|amount|figures?|numbers?|status|position|situation|exactly|roughly|really|actually|please|kindly|quickly|compared|comparing|comparison)$/;

/** The one run of words nothing else explains: "zubin pending fees" typed in small letters. */
export function unknownName(message: string): NameCandidate | null {
  const n = normalize(message);
  const runs: string[] = [];
  let last = -2;
  n.rawTokens.forEach((w, i) => {
    const low = w.toLowerCase();
    if (!/^[a-z]{3,}$/.test(low) || n.tokens[i] !== low || VOCAB.has(low) || NOT_NAMES.test(low) || detectConcepts(low).size || isOnlyWhatChanged(low)
      || !low.replace(ASKING, '').trim() || !low.replace(WHY, '').trim() || low.match(PERIOD)) return;
    if (last === i - 1) runs[runs.length - 1] += ` ${w}`; else runs.push(w);
    last = i;
  });
  return runs.length === 1 ? { text: runs[0], honorific: false } : null;
}

const WHY_ONLY = /^\s*(?:but |and |aur |और )?(?:why|kyon|kyun|kyu|क्यों)\b|^\s*(?:और )?(?:ऐसा )?क्यों/i;
const MOVED = /\b(?:chang\w*|drop\w*|fell|fall\w*|declin\w*|improv\w*|increas\w*|decreas\w*|gir(?:e|a|i|gaye|gaya)?|ghat\w*)\b|गिर(?:े|ा|ी)?|घट(?:े|ा|ी)?/gi;
const NOTHING = { record: null, day: null, when: null, against: null };

export function readPupilComparison(message: string, today: string, earlier: EarlierPupil): PupilQuestion | null {
  const slots = readSlots(message, today);
  if (slots.nameCandidates.length > 1 || slots.nameCandidates.some((n) => n.honorific)) return null;
  const refersBack = HIS.test(message);
  HIS.lastIndex = 0;
  const name = slots.nameCandidates[0] ?? (refersBack ? null : unknownName(message));
  let text = message;
  if (name) text = text.replace(name.text, ' ').replace(/(^|\s)['’]s\b/g, ' ');
  const refers = refersBack;
  if (!name) {
    // Without a name it is this pupil only right after an answer about them.
    if (!earlier.student || slots.className) return null;
    if (!refers && !(earlier.ask && WHY_ONLY.test(message)) && (EVERYONE.test(text) || !['fees', 'marks'].includes(earlier.module ?? '') || (earlier.module === 'fees' && OWN_TOPIC.test(text)))) return null;
  }
  text = text.replace(HIS, ' ');
  if (slots.className) text = text.replace(CLASS_WORDS, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  const t = normalize(text).text;
  const partial = !!t.match(WHY);
  const found = (ask: PupilAsk): PupilQuestion => ({ name, known: name ? null : earlier.student, className: slots.className, section: slots.section, ask, partial });

  // "Why?" right after one pupil's comparison.
  if (!name && partial && earlier.ask && isOnlyWhatChanged(text.replace(/\b(?:so|low|less|lower|higher|more|drop\w*|change\w*|did|it|happen\w*)\b|इतन\S*|कम|ज़्यादा|ऐसा/gi, ' '))) return found(earlier.ask);

  // "और अमन?" right after one pupil's comparison: the same for another.
  if (name && earlier.ask && isOnlyWhatChanged(text)) return found(earlier.ask);

  // "Why did they drop from half yearly to unit test 1" names the two exams all the same.
  const sides = readSides(text.replace(/\b(?:from|did|in|has|have)\b/gi, ' ').replace(MOVED, ' drop '), today, { sides: null, topic: null, when: null });
  if (sides?.sides.length === 2 && sides.sides.every((s) => s.exam) && sides.topics[0]?.kind === 'marks') {
    if (!name && !refers && earlier.module !== 'marks') return null;
    return found({ kind: 'marks', exams: [sides.sides[0].exam!, sides.sides[1].exam!], subject: sides.topics[0].subject });
  }
  // "Why did Riya drop in half yearly" is against the exam before that one, and with no exam named, the last two.
  const moved = new RegExp(MOVED.source, 'i').test(text);
  if (name && moved && !/\b(?:fees?|attendance|homework)\b|फीस|उपस्थिति/i.test(`${t} ${text}`) && (slots.exam || /\bmarks\b|अंक/.test(`${t} ${text}`) || partial) && !(t.match(PERIOD) ?? []).length) {
    return found({ kind: 'marks', exams: null, subject: slots.subject, ...(slots.exam ? { into: slots.exam } : {}) });
  }
  if (LAST_EXAM.test(t) && !slots.exam && (COMPARES.test(t) || BETTER.test(t) || BETTER.test(text) || /\b(?:two|2|do)\b|दो/.test(t))) {
    if (!name && !refers && earlier.module !== 'marks') return null;
    return found({ kind: 'marks', exams: null, subject: slots.subject });
  }

  // After her marks, only another exam question carries on without her name.
  if (!name && !refers && earlier.module !== 'fees') return null;
  const onFees = !name && earlier.module === 'fees';
  const q = readComparison(text, today, onFees ? { ...NOTHING, pending: { className: null, section: null }, when: { kind: 'day', date: today } } : NOTHING);
  if (!q?.topics.length) return null;
  const pending = q.topics.some((x) => x.kind === 'pending');
  const paid = q.topics.some((x) => x.kind === 'day' && ['fees', 'payers'].includes(x.topic.ask));
  if (!q.topics.every((x) => x.kind === 'pending' || (x.kind === 'day' && ['fees', 'payers'].includes(x.topic.ask)))) return null;
  // Plain "fees" for one pupil can mean either, so both are shown.
  const onlyPaid = /\b(?:paid|payments?|collected|deposit\w*|jama|gave|given)\b|जमा|भुगतान|दी|भरी/.test(`${t} ${text.toLowerCase()}`);
  const plain = !(pending && !paid) && !onlyPaid;
  const bare = pending && !paid && !/\b(?:pending|due|dues|outstanding|defaulters?|nahi|not)\b|बाकी|बकाया/.test(t);
  return found({ kind: 'fees', paid: paid || bare, pending: pending || plain, now: q.now, before: q.before, trimmed: q.trimmed });
}
