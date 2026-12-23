import type { UnsupportedReason } from './nlu/local-router';

// Replies that never need a lookup or a model: greetings, thanks, refusals and
// "that's outside what I do". English and Hindi; Hinglish gets the English text.

const EN: Record<Exclude<UnsupportedReason, 'general'>, string> = {
  greeting: 'Hi. Ask about attendance, fees, marks, follow-ups, or tell me to message teachers or parents.',
  thanks: "You're welcome.",
  destructive: "I can't do that. Bulk deletions, failing students and changing someone else's password are not things I'm allowed to do — please use the relevant screen with the right permissions.",
  identity: "I'm the SchoolOS assistant. I look up live school records (attendance, fees, marks, staff, admissions) and prepare actions like notices and leave approvals for you to approve.",
  out_of_scope: "That's outside what I can look up. Ask me about the school — for example \"attendance for class 6A last month\" or \"open leave requests\".",
};

const HI: Record<Exclude<UnsupportedReason, 'general'>, string> = {
  greeting: 'नमस्ते। उपस्थिति, फीस, अंक, फॉलो-अप के बारे में पूछिए, या शिक्षकों/अभिभावकों को संदेश भेजने को कहिए।',
  thanks: 'आपका स्वागत है।',
  destructive: 'मैं यह नहीं कर सकता। सारे रिकॉर्ड हटाना, छात्रों को फेल करना या किसी और का पासवर्ड बदलना मेरी अनुमति में नहीं है।',
  identity: 'मैं SchoolOS सहायक हूँ। मैं स्कूल के लाइव रिकॉर्ड (उपस्थिति, फीस, अंक, स्टाफ, प्रवेश) देखता हूँ और सूचना, छुट्टी स्वीकृति जैसे काम आपकी मंज़ूरी के लिए तैयार करता हूँ।',
  out_of_scope: 'यह मेरे दायरे से बाहर है। स्कूल के बारे में पूछिए — जैसे "कक्षा 6A की पिछले महीने की उपस्थिति" या "छुट्टी के अनुरोध खोलो"।',
};

export function cannedReply(reason: Exclude<UnsupportedReason, 'general'>, hindi: boolean): string {
  return (hindi ? HI : EN)[reason];
}
