// ── "How is the school doing?" (pure) ───────────────────────────────────────
// Matched on the whole message, so "how is the school doing in maths" and "how is
// Riya doing" are left to the answers that cover them.

import { normalize } from './nlu/normalize';
import { readSlots } from './nlu/slots';

export interface OverviewQuestion { className: string | null; section: string | null; span: 'usual' | 'month' | 'year'; /** One subject only. */ subject: string | null }

const ROOM = String.raw`(?:class ?)?(\d{1,2})(?:st|nd|rd|th)?(?: class)?[ -]?([a-h])?`;
const SPAN = String.raw`(?: (?:today|now|right now|nowadays|these days|currently|lately|overall|in general|generally|so far|aaj|aajkal|aaj kal|abhi|this week|is week))?`;
const LONG = String.raw`(?: (this month|is month|is mahine|this year|is year|is saal|this session))?`;
const DOING = String.raw`(?: (?:doing|going|performing|running|getting on|getting along|coming along|progressing|overall|as a whole))*`;
const SCHOOL = String.raw`(?:the |our |my )?(?:whole |entire )?school`;
const ALL_WELL = String.raw`(?:sab |sab kuch |everything )?(?:kaisa|kaisi|kaise|theek|thik|badhiya|ok|okay|fine|all right|alright)(?: (?:hai|h|chal raha hai|chal rahi hai|chal rha hai|chal raha|ja raha hai|chal rahe hain|perform kar raha hai))?(?: (?:kya|na))?`;

const FORMS = [
  `(?:how|how s|hows|how is|how are|how has) (?:${SCHOOL}|things|everything|all)(?: been)?${DOING}(?: (?:at|in|with) ${SCHOOL})?${LONG}${SPAN}${DOING}`,
  `(?:how|how s|hows|how is|how has) ${ROOM}(?: been)?${DOING}${LONG}${SPAN}`,
  `(?:how|how s|hows|how is|how are) ${SCHOOL}${DOING}${LONG}${SPAN}`,
  `(?:is )?(?:everything|all|sab|sab kuch) (?:ok|okay|fine|alright|all right|well|theek|thik)(?: hai)?(?: (?:kya|na))?(?: (?:at|in|with) ${SCHOOL})?${SPAN}`,
  `(?:give me |show me |show |tell me )?(?:a |an |the )?(?:quick |overall |full |complete |general )?(?:overview|summary|status|performance|progress|condition|health|picture|report) (?:of|for|about) (?:${SCHOOL}|${ROOM})${LONG}${SPAN}`,
  `(?:give me |show me |show |tell me )?(?:a |an |the )?(?:quick |overall |full |complete |general )?${SCHOOL} (?:overview|status|performance|progress|condition|health)${LONG}${SPAN}`,
  `(?:aaj |abhi |aajkal |aaj kal )?(?:hamara |apna |mera |humara )?school(?: (?:me|mein|ka|ki))?(?: (?:aaj|abhi|aajkal|aaj kal))?${LONG} ${ALL_WELL}`,
  `${LONG.trim()} ?school ka (?:haal|haal chaal|hal)(?: (?:batao|bataiye|kya hai|kaisa hai))?`,
  `${ROOM} (?:ka|ki) haal(?: (?:batao|bataiye|kya hai))?`,
  `${ROOM}(?: (?:ka|ki))?(?: (?:haal|performance))? (?:kaisa|kaisi|kaise)(?: (?:hai|chal raha hai|chal rahi hai|padh rahi hai|perform kar rahi hai))?`,
].map((f) => new RegExp(`^(?:so |and |hi |hello |ok |please |batao |tell me )?(?:${f})(?: (?:please|batao|bataiye|sir))?$`));

const NATIVE = /^(?:(?:हमारा|हमारे|अपना|मेरा|आज|आजकल|अभी|इस समय)\s+)*(?:स्कूल|विद्यालय)\s+(?:(?:में|का|की|आज|आजकल|अभी|इस महीने|इस साल)\s+)*(?:(?:सब|सब कुछ|हाल|हाल चाल|हालत|प्रदर्शन|स्थिति)\s+)*(?:कैसा|कैसी|कैसे|ठीक|क्या|बताओ|बताइए)(?:\s+(?:चल|जा|कर)\s+(?:रहा|रही|रहे))?(?:\s+(?:है|हैं))?(?:\s+क्या)?$/;
const NATIVE_ROOM = /^(?:कक्षा|क्लास)\s*(\d{1,2})\s*-?\s*([a-hA-H])?\s+(?:(?:का|की|आजकल|हाल|प्रदर्शन)\s+)*(?:कैसा|कैसी|कैसे)(?:\s+(?:चल|पढ़|पढ़|कर)\s+(?:रहा|रही|रहे))?(?:\s+(?:है|हैं))?$/;

const SUBJECT_WORD = String.raw`(?:maths?|mathematics|science|english|hindi|sst|social (?:science|studies)|computers?|sanskrit|physics|chemistry|biology|evs|gk|general knowledge|history|geography)`;

/** "In maths", "maths me", "how is maths going": the subject taken out, the rest read as before. */
export function readOverview(message: string): OverviewQuestion | null {
  const whole = readWhole(message);
  if (whole) return whole;
  const t = normalize(message.replace(/[?.!,।]/g, ' ')).text.replace(/में/g, 'me').replace(/स्कूल|विद्यालय/g, 'school').replace(/(?<!\p{M}|\p{L})(?:का|की|के)(?!\p{M}|\p{L})/gu, 'ka').replace(/बताओ|बताइए/g, 'batao').replace(/बच्चे|बच्चों|छात्र/g, 'bacche').replace(/कैस(?:ा|ी|े)/g, 'kaisa').replace(/चल(?= )/g, 'chal').replace(/रह(?:ा|ी|े)/g, 'raha').replace(/है\S*/g, 'hai').replace(/ठीक/g, 'theek').replace(/हाल/g, 'haal').replace(/\s+/g, ' ').trim();
  const { subject } = readSlots(t, '2026-01-01');
  if (!subject) return null;
  // "How is maths going (in class 6)": the subject stands where the school would.
  const inside = t.replace(new RegExp(`\\b(?:in|at|with) (?:the )?${SUBJECT_WORD}(?: subject)?\\b|\\b${SUBJECT_WORD}(?: subject)? (?:me|mein)\\b`), ' ').replace(/\bwe\b|\bstudents\b|\bbacche\b|\bkids\b|\bchildren\b/g, 'school').replace(/\s+/g, ' ').trim();
  const room = /\b(?:in|of|for) (?:class )?(\d{1,2} ?[a-h]?)\b|\b(?:class )?(\d{1,2} ?[a-h]?) (?:me|mein|ki|ka)\b|(?:कक्षा )(\d{1,2} ?[a-h]?)(?: (?:की|का|me))?/.exec(t);
  const standing = (room ? t.replace(room[0], ' ') : t).replace(new RegExp(`\\b(?:the )?${SUBJECT_WORD}(?: subject)?\\b`), room ? ` class ${room[1] ?? room[2] ?? room[3]} ` : ' school ').replace(/\s+/g, ' ').trim();
  for (const v of new Set([inside, standing])) {
    if (new RegExp(`\\b${SUBJECT_WORD}\\b`).test(v)) continue;
    const q = readWhole(v);
    if (q) return { ...q, subject };
  }
  return null;
}

function readWhole(message: string): OverviewQuestion | null {
  const plain = (s: string) => s.toLowerCase().replace(/[?.!,।'’]/g, ' ').replace(/\s+/g, ' ').trim();
  const raw = plain(message);
  const span = (t: string): OverviewQuestion['span'] => (/\b(?:month|mahine)\b|महीने/.test(t) ? 'month' : /\b(?:year|saal|session)\b|साल/.test(t) ? 'year' : 'usual');
  const found = (c?: string, s?: string): OverviewQuestion | null => (c && (Number(c) < 1 || Number(c) > 12) ? null : { className: c ? String(Number(c)) : null, section: s?.toUpperCase() ?? null, span: span(raw), subject: null });
  if (NATIVE.test(raw)) return found();
  const native = NATIVE_ROOM.exec(raw);
  if (native) return found(native[1], native[2]);
  const haal = /^(?:कक्षा|क्लास)\s*(\d{1,2})\s*-?\s*([a-h])?\s+(?:का|की)\s+(?:हाल|स्थिति|प्रदर्शन)(?:\s+(?:बताओ|बताइए|क्या है|कैसा है|कैसी है))?$/.exec(raw);
  if (haal) return found(haal[1], haal[2]);
  for (const t of new Set([raw, plain(normalize(message).text)])) {
    for (const re of FORMS) {
      const m = re.exec(t);
      if (!m) continue;
      const at = m.slice(1).findIndex((x) => x !== undefined && /^\d{1,2}$/.test(x));
      const next = at < 0 ? undefined : m[at + 2];
      return found(at < 0 ? undefined : m[at + 1], next && /^[a-h]$/.test(next) ? next : undefined);
    }
  }
  return null;
}
