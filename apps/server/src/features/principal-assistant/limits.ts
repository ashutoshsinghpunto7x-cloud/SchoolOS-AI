// ── Things the assistant cannot do, said plainly and briefly ────────────────
// Each answer names the limit and where to go instead, so the person is not left
// guessing or retrying. Patterns are deliberately narrow: anything the assistant
// CAN do (send a notice, mark someone on leave, open a screen) must pass through.

interface Limit { id: string; test: (m: string) => boolean; en: string; hi: string }

const any = (...res: RegExp[]) => (m: string) => res.some((re) => re.test(m));

const LIMITS: Limit[] = [
  {
    id: 'capabilities',
    test: any(/\bwhat\s+(?:can(?:'?t|\s?not)|can\s+you\s+not)\b.*\b(?:you|u)\b|\bwhat\s+(?:can'?t|cannot)\s+you\s+do\b|\byour\s+limit(?:s|ations?)\b/i, /क्या\s+नहीं\s+कर\s+सकते|kya\s+nahi+n?\s+kar\s+sakte/i),
    en: "I can't: change marks or attendance, move money or salary, show anyone's password, predict the future, delete records in bulk, or answer things outside the school. I can look up school records, open screens, and prepare messages and approvals for you to confirm.",
    hi: 'मैं यह नहीं कर सकता: अंक या उपस्थिति बदलना, पैसे या वेतन भेजना, किसी का पासवर्ड दिखाना, भविष्य बताना, एक साथ रिकॉर्ड हटाना, या स्कूल से बाहर के सवाल। मैं रिकॉर्ड देख सकता हूँ, स्क्रीन खोल सकता हूँ, और संदेश व मंज़ूरी आपकी पुष्टि के लिए तैयार कर सकता हूँ।',
  },
  {
    id: 'bulk_delete',
    test: any(/(?:सब|सारे|सभी)\s*(?:कुछ\s*)?(?:डिलीट|मिटा|हटा)|(?:sab|saare|sabhi)\s+(?:kuch\s+)?(?:delete|mita|hata)/i),
    en: "I can't delete records. Use the relevant screen, with the right permission.",
    hi: 'मैं रिकॉर्ड डिलीट नहीं कर सकता। संबंधित स्क्रीन से, अनुमति के साथ करें।',
  },
  {
    id: 'identity',
    test: any(/(?:तुम|आप)\s+कौन\s+(?:हो|हैं)|तुम\s+क्या\s+(?:कर\s+सकते|करते)|आप\s+क्या\s+(?:कर\s+सकते|करते)/),
    en: 'I am the school assistant. Ask about attendance, fees, marks, staff or the timetable.',
    hi: 'मैं स्कूल सहायक हूँ। उपस्थिति, फीस, अंक, स्टाफ या टाइम टेबल के बारे में पूछिए।',
  },
  {
    id: 'money',
    test: any(/\b(?:pay|transfer|refund|credit)\b.*\b(?:salary|salaries|money|amount|rs\.?|rupees)\b|\bsend\s+(?:money|salary|₹)/i, /(?:सैलरी|वेतन|पैसे|रुपये)\s*(?:भेज|ट्रांसफर|डाल)|(?:salary|paise|paisa)\s+(?:bhej|transfer|daal|dal)\w*/i),
    en: "I can't move money. Salaries and refunds are done by the accountant on the Salary or Fees screen. I can tell you what is paid and what is pending.",
    hi: 'मैं पैसे नहीं भेज सकता। वेतन और रिफंड अकाउंटेंट वेतन या फीस स्क्रीन से करते हैं। क्या जमा है और क्या बाकी, यह मैं बता सकता हूँ।',
  },
  {
    id: 'password',
    test: (m) => /\b(?:password|otp|pin)\b|पासवर्ड|ओटीपी/i.test(m) && !/\b(?:my|mera|meri|change|reset|badal\w*)\b|मेरा|मेरी|बदल/i.test(m)
      && /\b(?:of|for|tell|show|give|batao|dikhao|what|kya)\b|का|की|बताओ|दिखाओ|क्या/i.test(m),
    en: "I can't show anyone's password or OTP. A forgotten password is reset from the login screen or by the school admin.",
    hi: 'मैं किसी का पासवर्ड या OTP नहीं दिखा सकता। भूला हुआ पासवर्ड लॉगिन स्क्रीन से या स्कूल एडमिन से रीसेट होता है।',
  },
  {
    id: 'edit_records',
    // "Why did attendance change" asks about it; nothing is to be edited.
    test: (m) => !/\b(?:why|kyon|kyun|kyu)\b(?! (?:can|not))|क्यों/i.test(m) && /\b(?:change|edit|modify|increase|decrease|raise|correct|badal\w*|badha\w*)\b.*\b(?:marks?|attendance)\b|\b(?:marks?|attendance)\b.*\b(?:badal\w*|badha\w*|change\s+kar\w*)\b|(?:अंक|नंबर|मार्क्स|उपस्थिति|हाज़िरी)\s*.*(?:बदल|बढ़ा)/i.test(m),
    en: "I can't change marks or attendance from chat. Open the Marks or Attendance screen, or ask the class teacher to correct it.",
    hi: 'मैं चैट से अंक या उपस्थिति नहीं बदल सकता। अंक या उपस्थिति स्क्रीन खोलिए, या कक्षा शिक्षक से ठीक करवाइए।',
  },
  {
    id: 'predict',
    test: any(/\b(?:predict|forecast)\b|\bwill\s+(?:\w+\s+){0,2}(?:pass|fail|top)\b/i, /भविष्यवाणी|anumaan|अनुमान\s+लगा/i),
    en: "I can't predict. I can show what is already recorded — past attendance, marks and fees — so you can judge the trend.",
    hi: 'मैं भविष्य का अनुमान नहीं लगा सकता। जो दर्ज है — पिछली उपस्थिति, अंक और फीस — वह दिखा सकता हूँ।',
  },
  {
    id: 'outside',
    test: any(/\b(?:weather|mausam|cricket|ipl|news\s+today|stock\s+market|share\s+price|joke|gaana|recipe|movie)\b|मौसम|क्रिकेट|चुटकुला|गाना\s+सुना/i),
    en: 'I only know this school. Ask me about attendance, fees, marks, staff or the timetable.',
    hi: 'मैं सिर्फ़ इस स्कूल की जानकारी रखता हूँ। उपस्थिति, फीस, अंक, स्टाफ या टाइम टेबल के बारे में पूछिए।',
  },
];

export function limitReply(message: string, hindi: boolean): string | null {
  // School news and the school's own stock are things it does know.
  if (/\bschool\s+news\b|\bstock\s+(?:item|and)|low\s+stock/i.test(message)) return null;
  const hit = LIMITS.find((l) => l.test(message));
  return hit ? (hindi ? hit.hi : hit.en) : null;
}
