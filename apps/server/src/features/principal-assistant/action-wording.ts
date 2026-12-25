import { normalize } from './nlu/normalize';

// What a request says besides its details: is it a yes or a no, does it say NOT to do something,
// and does it leave someone out? Read by code, because approving what was refused, or messaging
// the very class that was to be left out, is the worst mistake an assistant can make.

const YES_WORDS = 'approve[ds]?|approval|accept|grant|sanction|allow|manzoor|manjoor|manzur|manjur|pass\\s+kar\\w*|de\\s+do|dedo|de\\s+dijiye|de\\s+dena|ok\\s+kar\\w*';
const HI_NO = '(?:मत|नहीं|नही|ना|न)';
const HI_YES = '(?:मंज़ूर|मंजूर|मंज़ूर|अप्रूव|स्वीकार|स्वीकृत|पास)';

const NOT_APPROVED = [
  new RegExp(String.raw`\b(?:do\s*n[o']?t|don['’]?t|dont|never|not|can['’]?t|cannot|won['’]?t)\s+(?:(?!need\b|worry\b)\w+\s+){0,2}?(?:approve|accept|grant|sanction|allow|give|pass)\b`, 'i'),
  /\b(?:mat|na|nahi|nahin|nhi)\s+(?:do|de|dena|deni|dijiye|dijiyega|karo|karna|karni|kariye|kar|milegi|milega|denge|dunga|dungi|manzoor|approve)\b/i,
  /\b(?:manzoor|manjoor|approve|accept|pass|allow)\s+(?:mat|na|nahi|nahin|nhi)\b/i,
  new RegExp(`${HI_NO}\\s+(?:दो|दे|देना|देनी|दीजिए|दीजिये|करो|करना|करनी|कीजिए|मिलेगी|मिलेगा|देंगे|${HI_YES})`),
  new RegExp(`${HI_YES}\\s+${HI_NO}`),
];
const REJECT = /\b(?:reject\w*|decline\w*|deny|denied|refuse\w*|turn(?:ed)?\s+down|disapprove\w*|namanzoor|na\s?manjoor|mana\s+kar\w*|radd|cancel\w*)\b|रिजेक्ट|अस्वीकार|नामंज़ूर|नामंजूर|मना\s+कर|रद्द|ख़ारिज|खारिज|कैंसिल/i;
const NOT_REJECTED = /\b(?:do\s*n[o']?t|don['’]?t|dont|never|not)\s+(?:\w+\s+)?(?:reject|decline|deny|refuse|cancel)|\b(?:reject|cancel|radd|mana)\s+(?:mat|na|nahi)\b|(?:रिजेक्ट|रद्द|मना|कैंसिल)\s+(?:मत|नहीं|न)(?=\s|$)/i;
const APPROVE = new RegExp(String.raw`\b(?:${YES_WORDS})\b|${HI_YES}|दे\s+दो|दे\s+दीजिए|दे\s+दीजिये|दे\s+देना`, 'i');

/** What was decided. Empty when it was not said clearly: the card then asks, and never assumes yes. */
export function readDecision(message: string): 'approve' | 'reject' | '' {
  if (NOT_REJECTED.test(message)) return '';
  if (REJECT.test(message) || NOT_APPROVED.some((re) => re.test(message))) return 'reject';
  return APPROVE.test(message) ? 'approve' : '';
}

/** "because we have exams", "kyunki …" — the reason to pass on. */
export function readReason(message: string): string {
  const m = /(?:\b(?:because|reason\s+is|due\s+to|kyunki|kyonki|kyuki)\b|क्योंकि|[:;]|[,.]\s+(?=(?:we|he|she|they|it|there)\b))\s*(.{3,})$/i.exec(message.trim());
  // "…, school mein kaam zyada hai isliye mana kar do": Hindi puts the reason first.
  const before = /[,;.]\s*([^,;.]{3,}?)[\s,]+(?:isliye|is\s+liye)\b|[,;।]\s*([^,;।]{3,}?)[\s,]+इसलिए/i.exec(message);
  const text = (before?.[1] ?? before?.[2] ?? m?.[1])?.trim().replace(/^["'“‘]+|["'”’]+$/g, '') ?? '';
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

/** Anything after "tell X that…" is somebody's words, not an instruction to us. */
const QUOTES_SOMEONE = /\b(?:bolo|bol\s+do|batao|bata\s+do|kaho|keh\s+do|likho|likh\s+do|message|notice)\s+(?:ki|that)\b|(?:बोलो|बताओ|कहो|लिखो|भेजो|नोटिस|संदेश)\s+कि/i;
const DONT = [
  /^\W*(?:(?:please|ok(?:ay)?|no|sorry|wait|hey|and|but|so)[\s,]+)*(?:do\s*n[o']?t|don['’]?t|dont|never|stop|no\s+need\s+to)\s+(?!you\b|worry\b|forget\b)[a-z]+/i,
  /\b(?:mat|na|nahi)\s+(?:bhej\w*|kar(?:o|na|iye|ni)?|lagao|lagana|dilao|dilana|bulao|hatao)\W*$/i,
  /\b(?:bhejna|karna|bhejo|karo|kar)\s+(?:mat|nahi|nahi\s+hai)\W*$/i,
  /(?:मत|नहीं|न)\s+(?:भेजो|भेजना|भेजें|भेजिए|करो|करना|करें|कीजिए|लगाओ|बुलाओ)[\s।!.]*$/,
];

/** The message says NOT to do it ("don't send any notice", "notice mat bhejo"). */
export function saysNotTo(message: string): boolean {
  if (DONT[0].test(message)) return true;
  return !QUOTES_SOMEONE.test(message) && DONT.slice(1).some((re) => re.test(message.trim()));
}

const LEAVING_OUT = /\b(?:except(?:ing)?|excluding|exclude|other\s+than|apart\s+from|but\s+not|leaving\s+out)\b|\bch?h?od\s*(?:kar|ke)\b|\bke\s+(?:alava|alawa|siva|siwa)\b|छोड़\s*कर|छोड़\s*कर|के\s+(?:अलावा|सिवा|सिवाय)/i;
/** "to all parents except class 6": the cards cannot leave anyone out, so this must never turn into "class 6". */
export const leavesSomeoneOut = (message: string): boolean => LEAVING_OUT.test(message);

/** Every class named in the message, as "6A", "7". */
export function classesNamed(message: string): string[] {
  const t = normalize(message).text;
  const found: string[] = [];
  for (const m of t.matchAll(/\bclass\s*(\d{1,2})(?:st|nd|rd|th)?\s*-?\s*([a-h])?(?![a-z\d])|\b(\d{1,2})\s?-?([a-h])(?![a-z\d])/g)) {
    const name = `${m[1] ?? m[3]}${(m[2] ?? m[4] ?? '').toUpperCase()}`;
    if (Number(m[1] ?? m[3]) <= 12 && !found.includes(name)) found.push(name);
  }
  return found;
}
