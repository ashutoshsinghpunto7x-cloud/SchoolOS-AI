// Short answers to the assistant itself: "yes", "cancel", "say that again". Said or typed with
// nothing (or a card) waiting, they are not questions about the school, and "outside what I can
// look up" is a poor answer to "no". Nothing here ever approves anything: only Confirm does.

export type SmallReply = 'yes' | 'no' | 'repeat';

const LEAD = '(?:ok(?:ay)?[\\s,]+|please\\s+|so\\s+)?';
const TAIL = '(?:\\s+(?:please|now|sir|madam|ji|जी))?\\s*[.!?।]*$';
const YES = new RegExp(`^${LEAD}(?:yes|yeah|yep|yup|sure|confirm(?:ed)?|approved?|proceed|go\\s+ahead|do\\s+it|yes\\s+do\\s+it|send\\s+it|h[a]+n?(?:\\s+ji)?|ji(?:\\s+haa?n)?|(?:haa?n\\s+)?kar\\s?do|(?:haa?n\\s+)?bhej\\s?do|हाँ|हां|जी(?:\\s+(?:हाँ|हां))?|(?:(?:हाँ|हां)\\s+)?(?:कर|भेज)\\s?दो|कन्फर्म)${TAIL}`, 'i');
const NO = new RegExp(`^${LEAD}(?:no|nope|nah|stop|cancel(?:\\s+(?:it|this|that|karo|kar\\s+do))?|nothing|never\\s?mind|forget\\s+it|(?:no[\\s,]+)?leave\\s+it|(?:no[\\s,]+)?(?:don'?t|do\\s+not)(?:\\s+(?:do|send)\\s+(?:it|that|this))?|nahi+n?|mat\\s+(?:karo|bhejo)|rehne\\s+do|chhodo|नहीं|नही|मत\\s+(?:करो|भेजो)|रहने\\s+दो|छोड़ो|रुको|कैंसिल(?:\\s+(?:करो|कर\\s+दो))?)${TAIL}`, 'i');
const REPEAT = new RegExp(`^${LEAD}(?:repeat(?:\\s+(?:that|it|again))?|say\\s+(?:that|it)?\\s*again|(?:can\\s+you\\s+)?(?:say|repeat)\\s+(?:that|it)(?:\\s+again)?|what\\s+did\\s+you\\s+say|come\\s+again|pardon|(?:phir|fir|dobara)\\s*(?:se)?\\s+(?:bolo|batao|bata\\s+do)|(?:फिर|दोबारा|दुबारा)\\s*(?:से)?\\s+(?:बोलो|बताओ|बोलिए|बताइए))${TAIL}`, 'i');
/** Agreeing words that are only an answer while a card is waiting; otherwise they are just thanks. */
const FINE = new RegExp(`^(?:ok(?:ay)?|theek\\s+hai|thik\\s+hai|ठीक\\s+है)${TAIL}`, 'i');

export function readSmallReply(message: string, cardWaiting: boolean): SmallReply | null {
  const m = message.trim();
  if (m.length > 40) return null;
  if (NO.test(m)) return 'no';
  if (YES.test(m) || (cardWaiting && FINE.test(m))) return 'yes';
  return REPEAT.test(m) ? 'repeat' : null;
}

export function smallReplyText(kind: SmallReply, s: { cardWaiting: boolean; lastReply: string | null }, hindi: boolean): string {
  const say = (en: string, hi: string) => (hindi ? hi : en);
  if (kind === 'yes') {
    return s.cardWaiting
      ? say('Please press Confirm on the card. I never save or send anything from the chat alone.', 'कृपया कार्ड पर Confirm दबाएँ। सिर्फ़ चैट से मैं कुछ सेव या भेजता नहीं हूँ।')
      : say('Nothing is waiting for your approval. What would you like me to do?', 'अभी आपकी मंज़ूरी के लिए कुछ बाकी नहीं है। बताइए, क्या करना है?');
  }
  if (kind === 'no') {
    return s.cardWaiting
      ? say('All right. Nothing was sent or changed.', 'ठीक है। कुछ भी भेजा या बदला नहीं गया।')
      : say('All right.', 'ठीक है।');
  }
  return s.lastReply ?? say("I haven't said anything yet. Ask me about attendance, fees, marks or the timetable.", 'मैंने अभी कुछ नहीं कहा है। उपस्थिति, फीस, अंक या टाइम टेबल के बारे में पूछिए।');
}
