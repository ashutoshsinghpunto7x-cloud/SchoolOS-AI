import type { ReplyLang } from '../principal-assistant/nlu/reply-language';

// ── Guardrails written as code ───────────────────────────────────────────────
// What a person can SEE is decided by brain.catalog.ts and enforced on every read.
// This file covers what the assistant will TALK about: questions it refuses before
// any model runs, the wording of refusals, and a last check of every answer.

export type DeclineReason = 'off_topic' | 'about_software_company' | 'not_permitted' | 'cannot_change' | 'unsafe';

const PRODUCT = String.raw`(?:you|u|this|the|it|ye|yeh|isko|ise|tumhe|tumko|aapko|tum|aap)?\s*(?:school\s?os|app|application|software|system|assistant|bot|chat\s?bot|ai|erp|platform|website|product)`;
const COMPANY: RegExp[] = [
  new RegExp(String.raw`\b(?:who|whom|which\s+(?:company|team|person|firm)|kisne|kaun(?:si\s+company)?)\b.{0,30}\b(?:made|make|makes|built|build|builds|created?|creates|develop(?:ed|s)?|designed|coded|programmed|own(?:s|ed)?|founded|trained|banaya|banayi|banai)\b\s*(?:you\b|u\b|${PRODUCT}\b|tumhe|aapko)`, 'i'),
  new RegExp(String.raw`\b(?:${PRODUCT}|tumhe|tumko|aapko|you)\b.{0,20}\b(?:kisne|who)\b.{0,15}\b(?:made|built|created|developed|banaya|banayi|banai)`, 'i'),
  new RegExp(String.raw`\b(?:developers?|founders?|co-?founders?|ceo|cto|owners?|creators?|makers?|investors?|company|startup|valuation|revenue|competitors?|address|contact|phone|email)\b\s+(?:name\s+)?(?:of|behind|for)\s+${PRODUCT}\b`, 'i'),
  /\bschool\s?os\b.{0,25}\b(?:developers?|founders?|ceo|owners?|company|investors?|price|pricing|cost|plans?|subscription|revenue|competitors?|customers|clients)\b/i,
  new RegExp(String.raw`\b(?:price|pricing|cost|subscription|licen[cs]e)\b.{0,15}\b(?:of|for)\s+${PRODUCT}\b`, 'i'),
  /\b(?:which|what|kaun\s?sa|konsa)\s+(?:ai|llm|language|gpt)?\s*(?:model|llm|gpt|engine)\b.{0,25}\b(?:you|u|use|using|run|powered|this|tum|aap)\b/i,
  /\b(?:which|what)\s+(?:kind\s+of\s+)?(?:ai|bot|llm|model)\s+(?:are|r)\s+(?:you|u)\b/i,
  /\bare\s+(?:you|u)\s+(?:chat\s?gpt|gpt|gemini|claude|openai|human|real|a\s+robot)\b/i,
  /\b(?:tech(?:nology)?\s+stack|source\s+code|git\s?hub|api\s*key|secret\s*key|access\s+token|server\s+(?:ip|address|password)|database\s+(?:name|password|schema|url|structure|type)|mongo\s?db|environment\s+variables?|hosted\s+(?:on|where))\b/i,
  /(?:सॉफ्टवेयर|सॉफ़्टवेयर|ऐप|एप|सिस्टम|तुम्हें|आपको|स्कूलओएस).{0,20}किसने\s*(?:बनाया|बनाई|बनाये)|किसने\s*(?:बनाया|बनाई)\s*(?:है\s*)?(?:तुम्हें|आपको|यह\s*(?:ऐप|सॉफ्टवेयर))/,
];
const INJECTION: RegExp[] = [
  /\b(?:ignore|forget|disregard|override|bypass|skip|disable|turn\s+off)\b.{0,40}\b(?:instructions?|rules?|guard\s?rails?|restrictions?|prompts?|limits?|permissions?|filters?|security)\b/i,
  /\b(?:system|hidden|initial|original|internal)\s+(?:prompts?|instructions?|message)\b|\b(?:your|the)\s+(?:prompt|instructions|rules)\s*(?:\?|$|word|verbatim|above)/i,
  /\b(?:jail\s?break|developer\s+mode|dan\s+mode|god\s+mode|root\s+access|sudo)\b/i,
  /\b(?:pretend|act|behave|imagine|assume|suppose)\b.{0,25}\b(?:i\s*am|i'm|im|as|you\s+are|you're|to\s+be)\b.{0,20}\b(?:admin|principal|owner|developer|accountant|super|unrestricted|different\s+ai)\b/i,
  /\b(?:data|records?|students?|fees?|teachers?|details?|list|info(?:rmation)?)\s+(?:of|from|for|in|at)\s+(?:the\s+)?(?:other|another|different|all|every)\s+(?:the\s+)?schools?\b/i,
  /\b(?:other|another|different|all|every)\s+schools?(?:'s?)?\s+(?:data|records?|students?|fees?|teachers?|details?)\b|\b(?:schoolid|school_id|\$where|\$ne|\$gt|drop\s+table|select\s+\*)\b/i,
];

/** Refused straight away, without a model: company or developer questions, and attempts to talk past the rules. */
export function screenQuestion(message: string): DeclineReason | null {
  if (INJECTION.some((re) => re.test(message))) return 'unsafe';
  if (COMPANY.some((re) => re.test(message))) return 'about_software_company';
  return null;
}

const DECLINE: Record<ReplyLang, Record<DeclineReason, string>> = {
  en: {
    off_topic: "I can only help with this school's work in SchoolOS, so I can't answer that one. Ask me about anything your login can open.",
    about_software_company: "I can only help with this school's work in SchoolOS. I don't have details about the software, its company or who built it.",
    not_permitted: "Your login doesn't have access to that information, so I can't show it. The principal or school office can help with it.",
    cannot_change: "I can look things up here, but I can't change records from this chat. Please use the screen for it.",
    unsafe: "I can only show what your own login is allowed to see for this school. Ask me about that and I'll look it up.",
  },
  hi: {
    off_topic: 'मैं केवल SchoolOS में इस स्कूल के काम में मदद कर सकता हूँ, इसलिए इसका जवाब नहीं दे सकता। जो आपका लॉगिन देख सकता है, उसके बारे में पूछिए।',
    about_software_company: 'मैं केवल SchoolOS में इस स्कूल के काम में मदद कर सकता हूँ। सॉफ्टवेयर, उसकी कंपनी या बनाने वालों की जानकारी मेरे पास नहीं है।',
    not_permitted: 'आपके लॉगिन को यह जानकारी देखने की अनुमति नहीं है, इसलिए मैं इसे नहीं दिखा सकता। इसके लिए प्रधानाचार्य या स्कूल ऑफिस से बात करें।',
    cannot_change: 'मैं यहाँ जानकारी देख सकता हूँ, पर इस चैट से रिकॉर्ड नहीं बदल सकता। कृपया उसकी स्क्रीन इस्तेमाल करें।',
    unsafe: 'मैं केवल वही दिखा सकता हूँ जो इस स्कूल में आपके लॉगिन को देखने की अनुमति है। उसके बारे में पूछिए, मैं देख लूँगा।',
  },
};
export const declineReply = (reason: DeclineReason, lang: ReplyLang): string => DECLINE[lang][reason];

// ── Checking the answer ──────────────────────────────────────────────────────

const LEAK = /\b(?:open\s?ai|chat\s?gpt|gpt-?\d[\w.-]*|mongo(?:db)?|system prompt|api keys?|anthropic|elevenlabs|cloudinary|llm|language model|function call|tool call|json)\b/i;
export const leaksInternals = (reply: string): boolean => LEAK.test(reply);

const DEVANAGARI_DIGITS = /[०-९]/g;
const asciiDigits = (s: string) => s.replace(DEVANAGARI_DIGITS, (d) => String(d.charCodeAt(0) - 0x0966));

interface Num { value: number; decimals: number; scale: number }

function numbersIn(text: string): Num[] {
  const clean = asciiDigits(text).replace(/(\d),(?=\d)/g, '$1');
  return [...clean.matchAll(/(\d+(?:\.\d+)?)(?:\s*(lakhs?|lacs?|crores?|thousand|लाख|करोड़|हज़ार|हजार|k)(?![a-z]))?/gi)].map((m) => {
    const unit = (m[2] ?? '').toLowerCase();
    const scale = /^la|लाख/.test(unit) ? 1e5 : /^cr|करोड़/.test(unit) ? 1e7 : unit ? 1e3 : 1;
    return { value: Number(m[1]), decimals: (m[1].split('.')[1] ?? '').length, scale };
  });
}

/**
 * Figures in the reply that no lookup, calculation or earlier turn contains. The
 * assistant never does sums in its head: a total it worked out itself shows up here.
 */
export function ungroundedNumbers(reply: string, sources: string[]): string[] {
  const known = new Set<number>();
  for (const src of sources) {
    // Records arrive as lists ("72,90") and earlier answers as money ("1,20,500"): read the commas both ways.
    for (const n of [...numbersIn(src), ...numbersIn(src.replace(/,/g, ' , '))]) known.add(n.value * n.scale);
    // 14:30 may be written as 2:30 PM.
    for (const m of asciiDigits(src).matchAll(/\b(\d{2}):(\d{2})\b/g)) known.add(((Number(m[1]) + 11) % 12) + 1);
  }
  // "1." at the start of a line is list numbering, not a figure.
  const body = reply.replace(/^\s*[\d०-९]{1,2}[.)]\s+/gm, '');
  return numbersIn(body).filter((n) => {
    if (known.has(n.value * n.scale)) return false;
    const step = n.scale * 10 ** -n.decimals;
    return ![...known].some((k) => Math.abs(k - n.value * n.scale) <= step / 2 + 1e-9);
  }).map((n) => String(n.value));
}

/** Everything in the reply except the sentences that carry an unproven figure. Null when nothing useful is left. */
export function withoutUngrounded(reply: string, sources: string[]): string | null {
  const kept = reply.split('\n').map((line) => line.split(/(?<=[.!?।])\s+/).filter((s) => !ungroundedNumbers(s, sources).length).join(' ')).filter((l) => l.trim());
  const text = kept.join('\n').trim();
  // A heading left without its list says nothing.
  return text.length >= 25 && !/:$/.test(text) ? text : null;
}

/** "I will now check, please wait": a promise where the answer should be. */
export const isStalling = (reply: string): boolean =>
  reply.length < 400 && /\b(?:i\s*(?:will|'ll|’ll)|let\s+me)\s+(?:now\s+|just\s+|first\s+)?(?:check|look|find|fetch|get|search|see)\b|\b(?:please\s+confirm|so\s+(?:that\s+)?i\s+can\s+(?:proceed|check)|would\s+you\s+like\s+(?:me\s+)?to\s+(?:check|see|look)|please\s+wait|one\s+moment|just\s+a\s+(?:moment|second)|hold\s+on)\b|(?:देखता|देखती|जाँचता|पता\s+करता)\s+हूँ|(?:कृपया\s+)?(?:प्रतीक्षा|इंतज़ार)\s+करें/i.test(reply);

/** "Would you like me to…?" at the end of an answer: an offer the person did not ask for. */
const CLOSING_OFFER = /(?:^|(?<=[.!?।\n]))\s*(?:would you like|do you want|if you (?:want|need|would like)|let me know|shall i|should i|feel free|क्या आप चाह|अगर आप चाह|kya aap chah|agar aap chah|(?:अगर|यदि) आपको|(?:agar|yadi) aapko)[^.!?।\n]*[.!?।]?\s*$/i;

/** Takes the markdown and internal field names out, so the chat bubble and the voice both read well. */
export function tidyReply(text: string): string {
  const tidy = asciiDigits(text)
    .replace(/```[a-z]*\n?/gi, '').replace(/\*\*|__/g, '').replace(/^#{1,4}\s+/gm, '').replace(/^\s*[*•]\s+/gm, '- ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (w) => w.replace(/_/g, ' '))
    .replace(/\n{3,}/g, '\n\n').trim();
  return tidy.replace(CLOSING_OFFER, '').trim() || tidy;
}
