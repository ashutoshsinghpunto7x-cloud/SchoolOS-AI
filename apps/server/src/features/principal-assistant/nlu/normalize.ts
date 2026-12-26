// ── Zero-token text normalisation ─────────────────────────────────────────────
// Principals type and speak in English, Hindi (Devanagari) and Hinglish, with
// spelling mistakes and speech-to-text noise. Everything downstream (concept
// detection, slot reading, routing) works on ONE canonical, lower-case Latin
// form so each rule is written once instead of once per spelling and script.

/** Devanagari word → canonical English token(s). Whole words only. */
const DEVANAGARI: Record<string, string> = {
  'आज': 'today', 'कल': 'kal', 'परसों': 'parso', 'अभी': 'now',
  'बच्चे': 'students', 'बच्चों': 'students', 'बच्चा': 'student', 'बच्चे़': 'students', 'छात्र': 'students', 'छात्रों': 'students',
  'विद्यार्थी': 'students', 'विद्यार्थियों': 'students', 'बालक': 'student',
  'शिक्षक': 'teacher', 'शिक्षकों': 'teachers', 'टीचर': 'teacher', 'टीचरों': 'teachers', 'अध्यापक': 'teacher', 'अध्यापकों': 'teachers',
  'स्टाफ': 'staff', 'कर्मचारी': 'staff',
  'सर': 'sir', 'मैडम': 'madam', 'मैम': 'madam', 'जी': 'ji',
  'कक्षा': 'class', 'क्लास': 'class', 'सेक्शन': 'section',
  'उपस्थित': 'present', 'हाज़िर': 'present', 'हाजिर': 'present',
  'अनुपस्थित': 'absent', 'गैरहाज़िर': 'absent', 'गैरहाजिर': 'absent', 'ग़ैरहाज़िर': 'absent',
  'उपस्थिति': 'attendance', 'हाज़िरी': 'attendance', 'हाजिरी': 'attendance', 'अटेंडेंस': 'attendance',
  'फीस': 'fees', 'शुल्क': 'fees', 'बाकी': 'pending', 'बाक़ी': 'pending', 'बकाया': 'pending', 'जमा': 'collected',
  'कितने': 'kitne', 'कितनी': 'kitne', 'कितना': 'kitne', 'कुल': 'total',
  'कौन': 'kaun', 'कौनसे': 'kaun', 'किस': 'kis', 'किन': 'kis', 'किसका': 'kis', 'किसकी': 'kis', 'किसके': 'kis', 'किसने': 'kis',
  'क्या': 'kya', 'है': 'hai', 'हैं': 'hai', 'था': 'tha', 'थी': 'thi', 'थे': 'the', 'थीं': 'thi',
  'आए': 'aaye', 'आये': 'aaye', 'आया': 'aaya', 'आई': 'aayi', 'आयी': 'aayi', 'नहीं': 'nahi',
  'हुए': 'hue', 'हुई': 'hui', 'हुआ': 'hua',
  'खोलो': 'kholo', 'खोलें': 'kholo', 'दिखाओ': 'dikhao', 'दिखाइए': 'dikhao', 'बताओ': 'batao', 'बताइए': 'batao', 'बोलो': 'bolo',
  'भेजो': 'bhejo', 'भेज': 'bhej', 'भेजें': 'bhejo', 'करो': 'karo', 'कर': 'kar', 'दो': 'do', 'दें': 'do',
  'पेज': 'page', 'स्क्रीन': 'screen', 'लिस्ट': 'list', 'सूची': 'list', 'नाम': 'names',
  'छुट्टी': 'leave', 'छुट्टियां': 'leave', 'छुट्टियाँ': 'leave', 'अवकाश': 'holiday', 'अनुरोध': 'requests', 'आवेदन': 'requests',
  'पर': 'par', 'पे': 'par', 'में': 'me', 'से': 'se', 'की': 'ki', 'का': 'ka', 'के': 'ke', 'को': 'ko', 'और': 'aur',
  'टाइमटेबल': 'timetable', 'समय': 'samay', 'सारणी': 'sarani',
  'परीक्षा': 'exam', 'परीक्षाएं': 'exam', 'आगामी': 'upcoming', 'अगली': 'next', 'अगले': 'next',
  'अंक': 'marks', 'अंकों': 'marks', 'नंबरों': 'marks', 'हाफ': 'half', 'ईयरली': 'yearly', 'इयरली': 'yearly', 'अर्धवार्षिक': 'half yearly', 'वार्षिक': 'annual', 'यूनिट': 'unit', 'टर्म': 'term', 'फाइनल': 'final',
  'नंबर': 'marks', 'रिज़ल्ट': 'result', 'परिणाम': 'result', 'फेल': 'fail', 'पास': 'pass',
  'सबसे': 'sabse', 'अच्छे': 'best', 'अच्छा': 'best', 'ज़्यादा': 'zyada', 'ज्यादा': 'zyada', 'कम': 'kam',
  'खर्च': 'expense', 'खर्चा': 'expense', 'खर्चे': 'expense', 'ख़र्च': 'expense', 'ख़र्चा': 'expense', 'वेतन': 'salary', 'सैलरी': 'salary',
  'बस': 'bus', 'बसों': 'buses', 'परिवहन': 'transport', 'जानकारी': 'info',
  'मिलने': 'milne', 'आगंतुक': 'visitors', 'विज़िटर': 'visitors', 'विजिटर': 'visitors', 'विज़िटर्स': 'visitors', 'विजिटर्स': 'visitors', 'मेहमान': 'visitors',
  'टॉपर': 'toppers', 'टॉपर्स': 'toppers', 'सारांश': 'summary', 'सुप्रभात': 'good morning', 'नमस्ते': 'namaste', 'धन्यवाद': 'thanks',
  'महीने': 'month', 'महीना': 'month', 'हफ्ते': 'week', 'हफ़्ते': 'week', 'सप्ताह': 'week', 'इस': 'is', 'पिछले': 'last', 'पिछली': 'last',
  'गणित': 'maths', 'विज्ञान': 'science', 'अंग्रेज़ी': 'english', 'अंग्रेजी': 'english', 'हिंदी': 'hindi', 'हिन्दी': 'hindi',
  'सूचना': 'notice', 'नोटिस': 'notice', 'संदेश': 'message', 'मैसेज': 'message', 'अभिभावकों': 'parents', 'अभिभावक': 'parents', 'माता-पिता': 'parents',
  'मंज़ूर': 'approve', 'मंजूर': 'approve', 'स्वीकृत': 'approve', 'अस्वीकार': 'reject', 'रद्द': 'cancel',
  'लगाओ': 'lagao', 'नियुक्त': 'assign', 'मीटिंग': 'meeting', 'बैठक': 'meeting',
  'पूछताछ': 'enquiry', 'इंक्वायरी': 'enquiry', 'इन्क्वायरी': 'enquiry', 'एंक्वायरी': 'enquiry', 'दाखिला': 'admission', 'प्रवेश': 'admission', 'दस्तावेज़': 'documents', 'दस्तावेज': 'documents',
  'जन्मदिन': 'birthday', 'बर्थडे': 'birthday', 'देर': 'late', 'लेट': 'late', 'सेटिंग्स': 'settings', 'पासवर्ड': 'password', 'डैशबोर्ड': 'dashboard', 'होम': 'home',
  'कैलेंडर': 'calendar', 'पाठ्यक्रम': 'syllabus', 'सिलेबस': 'syllabus', 'भर्ती': 'recruitment',
  // Number words (used for class / period numbers)
  'एक': '1', 'तीन': '3', 'चार': '4', 'पांच': '5', 'पाँच': '5', 'छह': '6', 'छः': '6', 'सात': '7', 'आठ': '8', 'नौ': '9', 'दस': '10',
  'ग्यारह': '11', 'बारह': '12',
  // Everyday words, so they are never mistaken for a name
  'मेरे': 'my', 'मेरा': 'my', 'मेरी': 'my', 'हमारे': 'our', 'स्कूल': 'school', 'विद्यालय': 'school', 'दे': 'de', 'लिए': 'liye',
  'वाले': 'wale', 'वाली': 'wali', 'वालों': 'walo', 'सभी': 'sabhi', 'सब': 'sab', 'कि': 'ki', 'ही': 'hi_', 'भी': 'bhi', 'तो': 'to',
  'अब': 'ab', 'तक': 'tak', 'कब': 'kab', 'कहाँ': 'kahan', 'कहां': 'kahan', 'कैसे': 'kaise', 'कैसी': 'kaisi', 'कैसा': 'kaisa',
  'हो': 'ho', 'रहा': 'raha', 'रही': 'rahi', 'रहे': 'rahe', 'गए': 'gaye', 'गई': 'gayi', 'गया': 'gaya', 'दिया': 'diya', 'लिया': 'liya',
  'करना': 'karna', 'करनी': 'karni', 'होगा': 'hoga', 'आने': 'aane', 'पूरी': 'poori', 'पूरा': 'poora', 'कुछ': 'kuch', 'कोई': 'koi',
  'कौनसा': 'kaun', 'कौनसी': 'kaun', 'किसी': 'kisi', 'जिन': 'jin', 'जिनकी': 'jin', 'उनकी': 'unki', 'नया': 'new', 'नए': 'new', 'नई': 'new',
  'मुझे': 'mujhe', 'हम': 'hum', 'आप': 'aap', 'बात': 'baat', 'बारे': 'baare', 'अच्छी': 'best', 'खराब': 'worst', 'बहुत': 'very',
  'दिन': 'day', 'दिनों': 'days', 'साल': 'year', 'रिपोर्ट': 'report', 'स्थिति': 'status', 'डिटेल्स': 'details', 'जल्दी': 'jaldi',
  // English words as Hindi speech-to-text writes them
  'अब्सेंट': 'absent', 'एब्सेंट': 'absent', 'ऐब्सेंट': 'absent', 'प्रेजेंट': 'present', 'प्रेज़ेंट': 'present', 'अटेंडेंट्स': 'attendance', 'अटेंडेन्स': 'attendance',
  'अप्रूव': 'approve', 'एप्रूव': 'approve', 'रिजेक्ट': 'reject', 'कैंसिल': 'cancel', 'कैंसल': 'cancel', 'लीव': 'leave',
  'स्टूडेंट': 'student', 'स्टूडेंट्स': 'students', 'टीचर्स': 'teachers', 'पेरेंट्स': 'parents', 'पैरेंट्स': 'parents', 'पेरेंट': 'parents',
  'व्हाट्सएप': 'whatsapp', 'व्हाट्सऐप': 'whatsapp', 'व्हाट्सअप': 'whatsapp', 'वॉट्सऐप': 'whatsapp', 'वाट्सएप': 'whatsapp',
  'डिफॉल्टर्स': 'defaulters', 'डिफॉल्टर': 'defaulters', 'डिफाल्टर': 'defaulters', 'मार्क्स': 'marks', 'रिजल्ट': 'result', 'एग्जाम': 'exam', 'एग्ज़ाम': 'exam',
  'रिमाइंडर': 'remind', 'रिमाइंड': 'remind', 'शेड्यूल': 'schedule', 'इवेंट': 'event', 'कार्यक्रम': 'event', 'प्रोग्राम': 'event', 'समारोह': 'event', 'हॉलिडे': 'holiday', 'पीरियड': 'period', 'रखो': 'rakho', 'रखें': 'rakho',
  'शुक्रिया': 'thanks', 'थैंक्यू': 'thanks', 'थैंक': 'thanks', 'यू': 'you', 'मत': 'mat', 'ना': 'na', 'न': 'na', 'देना': 'dena', 'देनी': 'dena', 'दीजिए': 'do', 'दीजिये': 'do',
  'सुबह': 'subah', 'शाम': 'shaam', 'दोपहर': 'dopahar', 'बजे': 'baje', 'तारीख': 'tarikh', 'लास्ट': 'last', 'मंथ': 'month', 'वीक': 'week', 'टुडे': 'today',
  'नर्सरी': 'nursery', 'एलकेजी': 'lkg', 'यूकेजी': 'ukg',
  'वन': '1', 'टू': '2', 'थ्री': '3', 'फोर': '4', 'फाइव': '5', 'सिक्स': '6', 'सेवन': '7', 'एट': '8', 'नाइन': '9', 'टेन': '10', 'इलेवन': '11', 'ट्वेल्व': '12',
  'पहली': '1', 'दूसरी': '2', 'तीसरी': '3', 'चौथी': '4', 'पांचवीं': '5', 'पाँचवीं': '5', 'छठी': '6', 'सातवीं': '7', 'आठवीं': '8', 'नौवीं': '9', 'दसवीं': '10', 'ग्यारहवीं': '11', 'बारहवीं': '12',
  'टेस्ट': 'test', 'पेपर': 'paper', 'होमवर्क': 'homework', 'गृहकार्य': 'homework', 'वाला': 'wala', 'चाहिए': 'chahiye',
};

/** Hinglish / misspelt Latin word → canonical token. */
const LATIN: Record<string, string> = {
  // people
  bache: 'students', bachche: 'students', bacche: 'students', bachhe: 'students', bche: 'students', bacha: 'student', bachcha: 'student',
  baccho: 'students', bachon: 'students', bachchon: 'students', bachcho: 'students', bacchon: 'students', bachho: 'students', bachhon: 'students',
  kaksha: 'class', kaksa: 'class', kaksh: 'class',
  kids: 'students', children: 'students', student: 'students', studnets: 'students', studends: 'students', vidyarthi: 'students', chhatra: 'students',
  teacher: 'teachers', techer: 'teachers', techers: 'teachers', teachr: 'teachers', shikshak: 'teachers', faculty: 'teachers',
  mam: 'madam', maam: 'madam', "ma'am": 'madam', madm: 'madam', mdm: 'madam', guruji: 'sir',
  // attendance
  attendence: 'attendance', atendence: 'attendance', atendance: 'attendance', attandance: 'attendance', attendnce: 'attendance',
  hazri: 'attendance', haziri: 'attendance', hajri: 'attendance', haajri: 'attendance', upasthiti: 'attendance',
  presnt: 'present', upasthit: 'present', hazir: 'present', haazir: 'present', hajir: 'present',
  absnt: 'absent', abesnt: 'absent', absant: 'absent', gairhazir: 'absent', gairhaazir: 'absent', anupasthit: 'absent',
  // fees & money
  fee: 'fees', fess: 'fees', feese: 'fees', feez: 'fees', shulk: 'fees',
  baaki: 'pending', baki: 'pending', bakaya: 'pending', bakki: 'pending', outstanding: 'pending', unpaid: 'pending', dues: 'fees pending', due: 'pending',
  jama: 'collected', collection: 'collected', collect: 'collected', received: 'collected', recieved: 'collected',
  kharcha: 'expense', kharch: 'expense', expenses: 'expense', spending: 'expense', spend: 'expense', spent: 'expense',
  tankhwah: 'salary', salaries: 'salary', vetan: 'salary',
  // question words
  kitne: 'kitne', kitni: 'kitne', kitna: 'kitne', kitno: 'kitne', ktne: 'kitne', ktni: 'kitne', kul: 'total',
  kon: 'kaun', kaunse: 'kaun', konse: 'kaun', kaun: 'kaun', kis: 'kis', kin: 'kis', kiska: 'kis', kiski: 'kis', kiske: 'kis', kisne: 'kis', kinhone: 'kis', kisko: 'kis',
  // verbs
  btao: 'batao', bta: 'batao', bata: 'batao', bataiye: 'batao', dikha: 'dikhao', dikhaiye: 'dikhao', dikhado: 'dikhao', dekhna: 'dekhna', dekhni: 'dekhna', dekhao: 'dikhao',
  khol: 'kholo', kholiye: 'kholo', kholdo: 'kholo',
  // time
  aj: 'today', aaj: 'today', todays: 'today', "today's": 'today', tday: 'today', tomorow: 'tomorrow', tommorow: 'tomorrow', tmrw: 'tomorrow',
  yesterdy: 'yesterday', yest: 'yesterday', yday: 'yesterday', ystrday: 'yesterday', kl: 'kal', parson: 'parso', mahine: 'month', mahina: 'month', hafte: 'week', hafta: 'week', saptah: 'week', pichle: 'last', pichhle: 'last', pichli: 'last', pichhli: 'last',
  // misc domain
  chutti: 'leave', chhutti: 'leave', chhuti: 'leave', chuti: 'leave', avkash: 'holiday', leaves: 'leave', arji: 'requests', application: 'requests', applications: 'requests',
  timetabel: 'timetable', 'time-table': 'timetable', pariksha: 'exam', exams: 'exam', examination: 'exam', imtihan: 'exam',
  ganit: 'maths', math: 'maths', mathematics: 'maths', vigyan: 'science', angrezi: 'english', samajik: 'sst',
  number: 'number', numbr: 'number', marks: 'marks', ank: 'marks', grade: 'marks', grades: 'marks', score: 'marks', scored: 'marks',
  enquiry: 'enquiry', enquiries: 'enquiry', inquiry: 'enquiry', inquiries: 'enquiry', enquires: 'enquiry', leads: 'enquiry',
  followup: 'followup', 'follow-up': 'followup', 'follow-ups': 'followup', followups: 'followup',
  visitor: 'visitors', visiter: 'visitors', mehman: 'visitors',
  shikayat: 'complaint', complaints: 'complaint', shikayaten: 'complaint',
  marammat: 'maintenance', repair: 'maintenance', repairs: 'maintenance',
  bus: 'buses', gaadi: 'buses', van: 'buses', vans: 'buses',
  birthdays: 'birthday', janamdin: 'birthday', janmdin: 'birthday', janmadin: 'birthday', karyakram: 'event', programme: 'event', bday: 'birthday',
  whatsap: 'whatsapp', watsapp: 'whatsapp', whatsaap: 'whatsapp', wa: 'whatsapp',
  massage: 'message', msg: 'message', messages: 'message', sandesh: 'message', text: 'message',
  notices: 'notice', circular: 'notice', suchna: 'notice', announcement: 'notice',
  meting: 'meeting', meetings: 'meeting',
  ptm: 'ptm',
};

/** Spoken number words → digits (class and period numbers). */
const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10', eleventh: '11', twelfth: '12', thirteenth: '13', fourteenth: '14', fifteenth: '15', sixteenth: '16', seventeenth: '17', eighteenth: '18', nineteenth: '19', twentieth: '20',
  ek: '1', teen: '3', char: '4', chaar: '4', paanch: '5', panch: '5', chhe: '6', che: '6', saat: '7', aath: '8', nau: '9', das: '10', gyarah: '11', barah: '12',
};

/** Section letters as spoken in Hindi ("6 ए", "सात बी"); only read as letters straight after a class number. */
const SPOKEN_LETTER: Record<string, string> = { 'ए': 'a', 'बी': 'b', 'सी': 'c', 'डी': 'd', 'ई': 'e', 'एफ': 'f', 'जी': 'g', 'एच': 'h' };

const DEVANAGARI_CHAR = /[\u0900-\u097F]/;

export interface NormalizedText {
  /** The message exactly as written (trimmed). */
  raw: string;
  /** Lower-case canonical Latin text, words separated by single spaces. */
  text: string;
  /** Canonical tokens, aligned with `rawTokens` (one entry per raw word; an entry may hold two words). */
  tokens: string[];
  /** The message's words before canonicalisation. */
  rawTokens: string[];
  hasDevanagari: boolean;
}

/** Splits on whitespace and punctuation but keeps admission numbers ("FNIC-2021-0101") and "6-A" whole. */
function splitRaw(raw: string): string[] {
  return raw
    .replace(/[“”"!?,;:()[\]{}|…]/g, ' ')
    .replace(/(\S)\.(\s|$)/g, '$1 ')
    .split(/\s+/)
    .map((t) => t.replace(/^[-'.]+|[-'.]+$/g, ''))
    .filter(Boolean);
}

/** "the number words" that are also ordinary Hinglish words, kept as words unless next to "class"/"period". */
const AMBIGUOUS_NUMBER_WORDS = new Set(['char', 'das', 'nau', 'che', 'ek', 'second']);

export function normalize(message: string): NormalizedText {
  // Hindi digits are digits too.
  const raw = message.trim().replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  const rawTokens = splitRaw(raw.replace(/\btime\s+table/gi, 'timetable').replace(/\bdate\s+sheet/gi, 'datesheet').replace(/टाइम\s+टेबल/g, 'टाइमटेबल'));
  const tokens = rawTokens.map((tok, i) => {
    if (DEVANAGARI_CHAR.test(tok)) {
      // Devanagari never takes a Latin case; strip the nukta-free variant only via the table.
      const before = rawTokens[i - 1] ?? '';
      if (SPOKEN_LETTER[tok] && (/^\d{1,2}$/.test(before) || /^\d{1,2}$/.test(DEVANAGARI[before] ?? ''))) return SPOKEN_LETTER[tok];
      if (tok === 'दो' && /^(?:कक्षा|क्लास|class)$/i.test(before)) return '2';
      // परीक्षाएँ and परीक्षाएं are the same word.
      return DEVANAGARI[tok] ?? DEVANAGARI[tok.replace(/ँ/g, 'ं')] ?? tok;
    }
    const low = tok.toLowerCase();
    if (LATIN[low]) return LATIN[low];
    const num = NUMBER_WORDS[low];
    if (num) {
      if (!AMBIGUOUS_NUMBER_WORDS.has(low)) return num;
      const prev = rawTokens[i - 1]?.toLowerCase();
      const next = rawTokens[i + 1]?.toLowerCase();
      if (prev === 'class' || prev === 'kaksha' || prev === 'period' || next === 'period' || next === 'number') return num;
    }
    return low;
  });
  // A canonical token may hold two words ("good morning" from सुप्रभात); `tokens` stays aligned with `rawTokens`.
  const text = tokens.join(' ').replace(/\s+/g, ' ').trim();
  return { raw, text, tokens, rawTokens, hasDevanagari: DEVANAGARI_CHAR.test(raw) };
}

export { DEVANAGARI_CHAR };
