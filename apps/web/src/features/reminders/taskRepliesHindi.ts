// The to-do commands in taskCommands.ts answer in English. When the person asked
// in Hindi (either script), the common answers are put into Hindi here. Task titles
// are the person's own words and are never changed; a line with no rule stays as it is.

import type { LocalReply } from './taskCommands';

const HINDI_WORDS = /[ऀ-ॿ]|\b(mera|mere|meri|mujhe|aaj|kal|kya|hai|hain|yaad|dilana|dilao|karo|kardo|nahi|nahin|haan|baje|hatao|batao|dikhao|wapas|kaam)\b/i;
export const askedInHindi = (text: string): boolean => HINDI_WORDS.test(text);

const time = (s: string) => s
  .replace(/^today at /, 'आज ').replace(/^tomorrow at /, 'कल ').replace(/^(\w+), /, (_, d: string) => `${DAYS[d] ?? d}, `).replace(/ at /, ' ');
const DAYS: Record<string, string> = { Monday: 'सोमवार', Tuesday: 'मंगलवार', Wednesday: 'बुधवार', Thursday: 'गुरुवार', Friday: 'शुक्रवार', Saturday: 'शनिवार', Sunday: 'रविवार' };
const extra = (rolled?: string, lead?: string) =>
  `${rolled ? ' (आज का यह समय निकल चुका है)' : ''}${lead ? `, ${lead} मिनट पहले भी बता दूँगा` : ''}`;
const TAIL = '( \\(that time has already passed today\\))?(?:, with a heads-up (\\d+) minutes before)?\\.';

const RULES: [RegExp, (m: string[]) => string][] = [
  [/^nothing is left on your list for today\.$/i, () => 'आज की सूची में कोई काम बाकी नहीं है।'],
  [/^you have (\d+) things? on your list today:$/i, (m) => `आज आपकी सूची में ${m[1]} काम हैं:`],
  [/^Next up: (\*\*.+\*\*) at (.+)\.$/, (m) => `अगला काम: ${m[1]}, ${m[2]} पर।`],
  [new RegExp(`^I'll remind you (?:about|to) (\\*\\*.+\\*\\*) (.+?)${TAIL}$`), (m) => `मैं आपको ${m[1]} के बारे में ${time(m[2])} पर याद दिलाऊँगा${extra(m[3], m[4])}।`],
  [new RegExp(`^Added (\\*\\*.+\\*\\*)\\. I'll remind you (.+?)${TAIL}$`), (m) => `${m[1]} जोड़ दिया। ${time(m[2])} पर याद दिलाऊँगा${extra(m[3], m[4])}।`],
  [/^I've added (\*\*.+\*\*) to your list\. What time should I remind you\?$/, (m) => `${m[1]} सूची में जोड़ दिया है। किस समय याद दिलाऊँ?`],
  [/^Added (\*\*.+\*\*) to your list\. Want a reminder\?.*$/, (m) => `${m[1]} सूची में जोड़ दिया। रिमाइंडर चाहिए तो समय बताइए, नहीं तो "नहीं" कहिए।`],
  [/^What should I remind you about, and at what time\?$/, () => 'किस बारे में और किस समय याद दिलाऊँ?'],
  [/^What should I remind you about (.+)\?$/, (m) => `${time(m[1])} पर किस बारे में याद दिलाऊँ?`],
  [/^What is the task\?$/, () => 'काम क्या है?'],
  [/^Okay, it is on your list without a reminder\.$/, () => 'ठीक है, यह बिना रिमाइंडर के आपकी सूची में है।'],
  [/^Okay, I won't send it\.$/, () => 'ठीक है, नहीं भेजूँगा।'],
  [/^There is nothing to undo\.$/, () => 'वापस करने के लिए कुछ नहीं है।'],
  [/^Undone \(.+\)\.$/, () => 'पिछला बदलाव वापस कर दिया।'],
  [/^Deleted (\*\*.+\*\*)(?: and its reminder)?\.$/, (m) => `${m[1]} हटा दिया।`],
  [/^Done: (\*\*.+\*\*)\. Your list is clear for today!$/, (m) => `हो गया: ${m[1]}। आज की सूची पूरी हो गई!`],
  [/^Done: (\*\*.+\*\*)\. (\d+) things? left\.$/, (m) => `हो गया: ${m[1]}। ${m[2]} काम बाकी हैं।`],
  [/^I couldn't find that task on your list\.$/, () => 'यह काम आपकी सूची में नहीं मिला।'],
  [/^every class has marked attendance today\. No one needs a reminder\.$/i, () => 'आज सभी कक्षाओं की उपस्थिति दर्ज हो चुकी है। किसी को याद दिलाने की ज़रूरत नहीं।'],
  [/^Send (.+) \(class teacher of (.+)\) a reminder to mark attendance now\?$/, (m) => `क्या ${m[1]} (${m[2]} के क्लास टीचर) को उपस्थिति दर्ज करने का रिमाइंडर अभी भेजूँ?`],
];

/** Each still works when tapped: taskCommands understands these words. */
const CHIPS: Record<string, string> = { 'What are my tasks?': 'मेरे आज के काम', 'Yes, send it': 'हाँ', No: 'नहीं', 'No reminder': 'नहीं' };

export function taskReplyInHindi(r: LocalReply, salutation?: string): LocalReply {
  const reply = r.reply.split('\n').map((line) => {
    const body = salutation && line.startsWith(`${salutation}, `) ? line.slice(salutation.length + 2) : line;
    for (const [re, to] of RULES) { const m = re.exec(body); if (m) return to(m); }
    return line;
  }).join('\n');
  return { reply, quickReplies: r.quickReplies?.map((c) => CHIPS[c] ?? c) };
}
