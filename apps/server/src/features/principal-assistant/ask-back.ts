// ── Asking back when a question could mean several things (pure) ────────────
// "कल कौन आया था?" may be about pupils, teachers or visitors. Rather than pick one,
// ask, with the possible questions ready to tap. Each option is a full question, so
// a tap needs nothing remembered.

import { normalize } from './nlu/normalize';
import { resolveWhen, stripWhen, type When } from './nlu/when';
import { shiftDays } from './date-range';
import { subjectsOf, type RecordSubject } from './record-question';

export interface AskBack { question: string; options: string[] }

const ABOUT_SOMEONE = /\b(?:students?|teachers?|staff|parents?|class|section|visitors|milne|girls?|boys?|sir|madam|fees|leave|late|marks|exam|test|homework|bus(?:es)?|school|office|reception|meeting|event|interview|candidate)\b/;
const NOT_COME = /\babsent\b|\bnahi\s+(?:aaye|aaya|aayi)\b|\bnot\s+(?:come|came|present)\b|\bdid(?:n'?t|\s+not)\s+come\b/;
const CAME = /\b(?:aaye|aaya|aayi|came|come|present)\b/;
/** Only a day, with words that ask but name no subject: "कल का बताओ", "what about yesterday". */
const NO_SUBJECT = /^(?:(?:ka|ki|ke|ko|me|batao|dikhao|tell|me|about|show|what|kya|hua|happened|tha|thi|the|on|for|of|and|aur|report|details?|data|list|status|summary|sab|kuch|please|is|was|info|school)\s*)*$/;

/** The day as the person would type it again. */
function dayWord(when: When, today: string, hindi: boolean): string {
  if (when.kind === 'range') return when.label[hindi ? 'hi' : 'en'];
  if (when.date === today) return hindi ? 'आज' : 'today';
  if (when.date === shiftDays(today, -1)) return hindi ? 'कल' : 'yesterday';
  if (when.date === shiftDays(today, -2)) return hindi ? 'परसों' : 'day before yesterday';
  return new Date(`${when.date}T12:00:00Z`).toLocaleDateString(hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function askBack(message: string, today: string, hindi: boolean): AskBack | null {
  const t = normalize(message).text;
  const when = resolveWhen(message, today);
  if (!when || (when.kind === 'day' ? when.date : when.from) > today) return null;
  if (subjectsOf(t, message.toLowerCase()).length) return null;
  const day = dayWord(when, today, hindi);
  const who = /\b(?:kaun|who|kitne|how many|names?)\b/.test(t) && !ABOUT_SOMEONE.test(t);
  // A name in the question ("did Riya come") is not a doubt about the group.
  const extra = normalize(stripWhen(message)).text.replace(/\b(?:kaun|who|kitne|how|many|names?|all|aaye|aaya|aayi|came|come|present|absent|nahi|not|did|didn'?t|tha|thi|the|hai|was|were|is|are|log|people|persons?|batao|list|total|se|ka|ki|ke|in|to|on)\b|[?.!,।]/g, ' ').trim();

  if (who && NOT_COME.test(t) && !extra) {
    return hindi
      ? { question: `${day} कौन नहीं आया — बच्चे या शिक्षक?`, options: [`${day} अनुपस्थित बच्चों के नाम`, `${day} अनुपस्थित शिक्षकों के नाम`] }
      : { question: `Who was absent ${day} — students or teachers?`, options: [`Names of absent students ${day}`, `Names of absent teachers ${day}`] };
  }
  if (who && CAME.test(t) && !extra) {
    return hindi
      ? { question: `${day} कौन आया — किसके बारे में पूछ रहे हैं?`, options: [`${day} कितने बच्चे आए`, `${day} कौन से शिक्षक आए`, `${day} कौन से विज़िटर आए`] }
      : { question: `Who came ${day} — which do you mean?`, options: [`How many students came ${day}`, `Which teachers came ${day}`, `Which visitors came ${day}`] };
  }
  const rest = normalize(stripWhen(message)).text.replace(/[?.!,।]/g, ' ').replace(/\b(?:today|yesterday|now)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (NO_SUBJECT.test(rest) && !(when.kind === 'day' && when.date === today && /\b(?:summary|report|status)\b/.test(t))) {
    return hindi
      ? { question: `${day} के बारे में क्या जानना है?`, options: [`${day} की उपस्थिति`, `${day} की फीस जमा`, `${day} के विज़िटर`, `${day} का होमवर्क`] }
      : { question: `What would you like to know about ${day}?`, options: [`Attendance ${day}`, `Fees collected ${day}`, `Visitors ${day}`, `Homework ${day}`] };
  }
  return null;
}

const TOPIC: Record<RecordSubject | 'absent' | 'late' | 'fees', { en: (d: string) => string; hi: (d: string) => string }> = {
  visitors: { en: (d) => `Visitors ${d}`, hi: (d) => `${d} के विज़िटर` },
  homework: { en: (d) => `Homework ${d}`, hi: (d) => `${d} का होमवर्क` },
  birthdays: { en: (d) => `Birthdays ${d}`, hi: (d) => `${d} के जन्मदिन` },
  enquiries: { en: (d) => `New enquiries ${d}`, hi: (d) => `${d} की पूछताछ` },
  leave: { en: (d) => `Who was on leave ${d}`, hi: (d) => `${d} कौन छुट्टी पर था` },
  events: { en: (d) => `Events ${d}`, hi: (d) => `${d} के कार्यक्रम` },
  expenses: { en: (d) => `Expenses ${d}`, hi: (d) => `${d} का खर्च` },
  plan: { en: (d) => `Who did not tick the lesson plan ${d}`, hi: (d) => `${d} लेसन प्लान किसने टिक नहीं किया` },
  absent: { en: (d) => `Attendance ${d}`, hi: (d) => `${d} की उपस्थिति` },
  late: { en: (d) => `Who came late ${d}`, hi: (d) => `${d} कौन देर से आया` },
  fees: { en: (d) => `Fees collected ${d}`, hi: (d) => `${d} की फीस जमा` },
};

/** Two or more things asked at once about a day: offer them one at a time instead of answering half. */
export function splitQuestion(message: string, today: string, hindi: boolean): AskBack | null {
  const t = normalize(message).text;
  const when = resolveWhen(message, today);
  if (!when || (when.kind === 'day' ? when.date : when.from) > today) return null;
  const topics: (keyof typeof TOPIC)[] = [...subjectsOf(t, message.toLowerCase())];
  if (/\b(?:absent|attendance)\b/.test(t)) topics.push('absent');
  if (/\blate\b|\bder\b/.test(t) && !/\blate fees\b/.test(t)) topics.push('late');
  if (/\bfees\b/.test(t)) topics.push('fees');
  // "Absent or on leave" is one question: the absent list gives each one's leave.
  if (topics.length < 2 || (topics.length === 2 && topics.includes('leave') && topics.includes('absent'))) return null;
  const day = dayWord(when, today, hindi);
  return {
    question: hindi ? 'इसमें एक से ज़्यादा सवाल हैं। पहले कौन सा बताऊँ?' : 'That is more than one question. Which should I answer first?',
    options: topics.slice(0, 4).map((k) => TOPIC[k][hindi ? 'hi' : 'en'](day)),
  };
}
