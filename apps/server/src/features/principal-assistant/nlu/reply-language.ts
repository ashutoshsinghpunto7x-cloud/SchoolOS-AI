// ── Which language did the person use? ───────────────────────────────────────
// The reply follows the language SPOKEN, not the script it arrives in. Browser
// speech-to-text writes Hindi in English letters when the mic is set to English
// ("aaj kitne bachche absent hain") and writes English in Devanagari when it is
// set to Hindi ("हाउ मेनी स्टूडेंट्स आर एब्सेंट"), so the words decide.

export type ReplyLang = 'en' | 'hi';

const DEVANAGARI = /[ऀ-ॿ]/;

/** English words as Hindi speech-to-text spells them. Content words are also common inside Hindi sentences. */
const LOAN_WORDS: Record<string, string> = {
  'स्टूडेंट': 'student', 'स्टूडेंट्स': 'students', 'टीचर्स': 'teachers', 'पेरेंट्स': 'parents', 'क्लासेस': 'classes',
  'एब्सेंट': 'absent', 'अब्सेंट': 'absent', 'ऐब्सेंट': 'absent', 'प्रेजेंट': 'present', 'प्रेज़ेंट': 'present', 'अटेंडेंस': 'attendance', 'अटेंडेन्स': 'attendance',
  'फी': 'fee', 'फ़ीस': 'fees', 'फीज': 'fees', 'पेंडिंग': 'pending', 'कलेक्शन': 'collection', 'कलेक्टेड': 'collected', 'डिफॉल्टर्स': 'defaulters',
  'लीव': 'leave', 'रिक्वेस्ट': 'request', 'रिक्वेस्ट्स': 'requests', 'समरी': 'summary', 'ब्रीफिंग': 'briefing', 'मार्क्स': 'marks', 'रिजल्ट': 'result',
  'एग्जाम': 'exam', 'एग्जाम्स': 'exams', 'एग्ज़ाम': 'exam', 'सब्स्टीट्यूट': 'substitute', 'सब्स्टिट्यूट': 'substitute', 'अर्जेंट': 'urgent', 'अलर्ट': 'alerts',
  'मंडे': 'monday', 'ट्यूजडे': 'tuesday', 'वेडनेसडे': 'wednesday', 'थर्सडे': 'thursday', 'फ्राइडे': 'friday', 'सैटरडे': 'saturday', 'संडे': 'sunday',
  'सोमवार': 'monday', 'मंगलवार': 'tuesday', 'बुधवार': 'wednesday', 'गुरुवार': 'thursday', 'गुरूवार': 'thursday', 'वीरवार': 'thursday',
  'शुक्रवार': 'friday', 'शनिवार': 'saturday', 'रविवार': 'sunday', 'इतवार': 'sunday',
};

/** English grammar words in Devanagari: these only appear when the sentence itself is English. */
const ENGLISH_GRAMMAR: Record<string, string> = {
  'हाउ': 'how', 'हाऊ': 'how', 'मेनी': 'many', 'मैनी': 'many', 'मच': 'much', 'व्हाट': 'what', 'वॉट': 'what', 'व्हाट्स': "what's", 'हू': 'who', 'विच': 'which',
  'व्हेन': 'when', 'व्हेयर': 'where', 'व्हाई': 'why', 'इज': 'is', 'इज़': 'is', 'आर': 'are', 'वाज': 'was', 'वॉज': 'was', 'वॉज़': 'was', 'हैज': 'has', 'हैज़': 'has',
  'द': 'the', 'ऑफ': 'of', 'ऑफ़': 'of', 'फॉर': 'for', 'फ़ॉर': 'for', 'इन': 'in', 'ऑन': 'on', 'टू': 'to', 'एंड': 'and', 'शो': 'show', 'मी': 'me', 'गिव': 'give', 'टेल': 'tell',
  'ओपन': 'open', 'प्लीज': 'please', 'प्लीज़': 'please', 'माय': 'my', 'टुडे': 'today', 'टुडेज': "today's", 'टुडेज़': "today's", 'टुमॉरो': 'tomorrow', 'यस्टरडे': 'yesterday',
  'लास्ट': 'last', 'दिस': 'this', 'मंथ': 'month', 'वीक': 'week', 'हिज': 'his', 'हर': 'her', 'सेंड': 'send', 'पेड': 'paid', 'ही': 'he', 'शी': 'she',
};

/** Hindi words that settle the question on their own, in either script. */
const HINDI_DEVANAGARI = new Set(('है हैं हूँ हूं था थी थे का की के को में से ने पर और क्या कौन कितने कितनी कितना कब कहाँ कहां कैसे कैसी क्यों ' +
  'बताओ बताइए बताइये दिखाओ दिखाइए खोलो भेजो करो आज कल नहीं इस उस मेरे मेरा मुझे सबसे सभी').split(' '));
const HINDI_LATIN = new Set(('hai hain hoon tha thi kitne kitni kitna ktne kaun kon kaunse kab kahan kaise kaisi kyu kyun kyon kya kiska kiski kiske kisne kisko ' +
  'batao btao bataiye bataye bata dikhao dikhaiye dikha kholo khol bhejo bhej karo kardo karna chahiye nahi nahin aaj abhi kal parso subah ' +
  'ka ki ke ko mein ne aur wale wali wala bachche bacche bache bachcho baccho bachchon chutti chhutti chhuti hazri haziri hajri upasthiti baaki baki bakaya jama ' +
  'aaya aayi aaye gaya gayi gaye diya liya raha rahe rahi hua hui hue uska uski uske usko usne unka unki unke unko inka inki iska iski iske isko isne ' +
  'mujhe mera mere meri hamare humare sabse sabhi saare saari pichle pichhle pichli mahine mahina hafte hafta namaste namaskar shukriya dhanyavaad suprabhat ' +
  'yaad dilana dilao haan theek accha acha').split(' '));
/** English words that settle it the other way. Topic words both languages share (class, fees, attendance) count for neither. */
const ENGLISH_LATIN = new Set(("how many much what what's who whom which when where why is are was were has have had do does did the of for in on at to and or with from about " +
  'show me give tell open please my his her their he she they him them today today\'s tomorrow yesterday last this month week pending summary list any all ' +
  'send mark assign approve reject create schedule remind hi hello hey good morning thanks thank you can could would should').split(' '));

const wordsOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}'\s]/gu, ' ').split(/\s+/).filter(Boolean);

/** Null when the words fit both languages ("7 A", "Akshay fees"). */
export function detectLanguage(message: string): ReplyLang | null {
  const words = wordsOf(message);
  let hi = 0;
  let en = 0;
  words.forEach((w, i) => {
    if (DEVANAGARI.test(w)) {
      if (HINDI_DEVANAGARI.has(w)) hi += 1;
      else if (ENGLISH_GRAMMAR[w]) en += 1;
      return;
    }
    // "is mahine", "is hafte": here "is" is the Hindi "this".
    if (w === 'is' && /^(mah?in|haft|saal|saptah|class)/.test(words[i + 1] ?? '') && words.some((x) => HINDI_LATIN.has(x))) hi += 1;
    else if (HINDI_LATIN.has(w)) hi += 1;
    else if (ENGLISH_LATIN.has(w)) en += 1;
  });
  if (hi || en) return hi >= en ? 'hi' : 'en';
  if (!DEVANAGARI.test(message)) return null;
  // Devanagari with no grammar word at all: English only if every word is an English one.
  return words.every((w) => !DEVANAGARI.test(w) || LOAN_WORDS[w]) ? null : 'hi';
}

/** The language to answer in. A message that fits both follows the person's previous one. */
export function replyLanguage(message: string, history: { role: string; content: string }[] = []): ReplyLang {
  const own = detectLanguage(message);
  if (own) return own;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role !== 'user') continue;
    const earlier = detectLanguage(history[i].content);
    if (earlier) return earlier;
  }
  return DEVANAGARI.test(message) ? 'hi' : 'en';
}

/** Rewrites English that arrived in Devanagari into English letters, so the router reads it normally. */
export function romaniseEnglish(message: string, lang: ReplyLang): string {
  if (!DEVANAGARI.test(message)) return message;
  return message.replace(/[ऀ-ॣ०-ॿ]+/g, (w) => LOAN_WORDS[w] ?? (lang === 'en' ? ENGLISH_GRAMMAR[w] : undefined) ?? w);
}

export const isKnownHindiWord = (w: string): boolean => HINDI_DEVANAGARI.has(w) || !!LOAN_WORDS[w] || !!ENGLISH_GRAMMAR[w];

// ── Names written in Devanagari ──────────────────────────────────────────────
const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};
const VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ऑ': 'o',
};

/** "अक्षय" → "akshay", "शर्मा" → "sharma". Close to how the name is spelt, not exact. */
export function transliterate(word: string): string {
  const w = word.normalize('NFD').replace(/सिंह/g, 'सिंघ').replace(/़/g, '');
  let out = '';
  for (let i = 0; i < w.length; i++) {
    const ch = w[i];
    if (CONSONANTS[ch]) {
      out += CONSONANTS[ch];
      const next = w[i + 1];
      const last = i === w.length - 1;
      if (!last && next !== '्' && !(next in VOWELS && !/[अ-औऑ]/.test(next))) out += 'a';
    } else if (VOWELS[ch]) out += VOWELS[ch];
    else if (ch === 'ं' || ch === 'ँ') out += /[पफबभम]/.test(w[i + 1] ?? '') ? 'm' : 'n';
  }
  return out;
}

/** One spelling for the many ways a name is written in English letters. */
const simplify = (s: string) => s.toLowerCase().replace(/x/g, 'ksh').replace(/ph/g, 'f').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/c(?!h)/g, 'k')
  .replace(/chh/g, 'ch').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/(.)\1+/g, '$1');
const skeleton = (s: string) => simplify(s).replace(/[aeiouh]/g, '');

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The one school name this Devanagari word spells, or null when none (or several equally) fit. */
export function matchName(word: string, names: Iterable<string>): string | null {
  const said = transliterate(word);
  const sk = skeleton(said);
  if (said.length < 3 || !sk) return null;
  const limit = said.length >= 6 ? 2 : 1;
  let best: string | null = null;
  let bestAt = limit + 1;
  let tied = false;
  for (const name of names) {
    if (skeleton(name) !== sk) continue;
    const d = distance(simplify(said), simplify(name));
    if (d < bestAt) { best = name; bestAt = d; tied = false; } else if (d === bestAt && name !== best) tied = true;
  }
  return tied ? null : best;
}
