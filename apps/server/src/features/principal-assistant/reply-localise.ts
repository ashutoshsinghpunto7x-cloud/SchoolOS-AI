import type { ReplyLang } from './nlu/reply-language';

// ── Hindi for the fixed sentences ─────────────────────────────────────────────
// reply-templates.ts already writes both languages. The sentences built elsewhere
// (class-teacher answers, "which one do you mean?", alerts, the briefing) are in
// English; they are put into Hindi here, line by line, just before the reply is
// sent. Names and figures are copied through untouched; a line with no rule is
// left exactly as it was.

const DAYS: Record<string, string> = {
  Monday: 'सोमवार', Tuesday: 'मंगलवार', Wednesday: 'बुधवार', Thursday: 'गुरुवार', Friday: 'शुक्रवार', Saturday: 'शनिवार', Sunday: 'रविवार',
};
const MONTHS: Record<string, string> = {
  January: 'जनवरी', February: 'फ़रवरी', March: 'मार्च', April: 'अप्रैल', May: 'मई', June: 'जून', July: 'जुलाई', August: 'अगस्त',
  September: 'सितंबर', October: 'अक्टूबर', November: 'नवंबर', December: 'दिसंबर',
};
const PERIODS: [RegExp, string][] = [
  [/\blast (\d+) days\b/g, 'पिछले $1 दिन'], [/\blast (\d+) months\b/g, 'पिछले $1 महीने'], [/\blast month\b/g, 'पिछला महीना'], [/\bthis month\b/g, 'यह महीना'],
  [/\blast week\b/g, 'पिछला सप्ताह'], [/\byesterday\b/g, 'कल'], [/\btoday\b/g, 'आज'],
];

const swap = (s: string, map: Record<string, string>) => s.replace(/\b[A-Z][a-z]+\b/g, (w) => map[w] ?? w);
/** A date or period phrase: "Monday, 21 December", "last 30 days". */
const when = (s: string) => PERIODS.reduce((t, [re, to]) => t.replace(re, to), swap(swap(s, DAYS), MONTHS));
/** "today" → "आज"; "on Monday, 21 December" → "सोमवार, 21 दिसंबर को". */
const onDay = (s: string) => (s === 'today' ? 'आज' : `${when(s.replace(/^on /, ''))} को`);
/** "Anjali Sharma (class teacher of 6A)" / "Akshay Sharma (class 6A)". */
const person = (s: string) => s.replace(/\(class teacher of ([^)]+)\)/, '(कक्षा $1 के क्लास टीचर)').replace(/\(class ([^)]+)\)/, '(कक्षा $1)');

const PRESENCE: Record<string, string> = {
  present: 'उपस्थित', absent: 'अनुपस्थित', 'present but late': 'उपस्थित, पर देर से', 'present (marked late)': 'उपस्थित (देर से)', 'present for a half day': 'आधे दिन के लिए उपस्थित',
  'on approved leave': 'स्वीकृत छुट्टी पर', late: 'देर से', 'half day': 'आधा दिन', 'leave approved': 'स्वीकृत छुट्टी',
};

const CHECKS: Record<string, string> = {
  'student attendance': 'छात्र उपस्थिति', 'periods without a teacher': 'बिना शिक्षक वाले पीरियड', 'leave requests': 'छुट्टी अनुरोध', 'mock tests': 'मॉक टेस्ट', exams: 'परीक्षाएँ',
  maintenance: 'मरम्मत', 'admission follow-ups': 'प्रवेश फॉलो-अप', stock: 'स्टॉक', 'teachers on leave': 'छुट्टी पर शिक्षक', 'purchases and expenses': 'खरीद और खर्च',
  events: 'कार्यक्रम', visitors: 'आगंतुक',
};

type Rule = [RegExp, string | ((m: string[]) => string)];
const DAY = '(today|on .+?)';

const RULES: Rule[] = [
  // Fixed service sentences
  [/^Hi\. Ask about attendance.*$/, 'नमस्ते। उपस्थिति, फीस, अंक, फॉलो-अप के बारे में पूछिए, या शिक्षकों/अभिभावकों को संदेश भेजने को कहिए।'],
  [/^I couldn't put an answer together.*$/, 'अभी इसका जवाब तैयार नहीं हो पाया। कृपया फिर से कोशिश करें या सवाल दूसरे शब्दों में पूछें।'],
  [/^I couldn't reach that data just now.*$/, 'अभी यह जानकारी नहीं मिल पाई, इसलिए मैं अंदाज़ा नहीं लगाऊँगा। थोड़ी देर में फिर कोशिश करें।'],
  [/^I couldn't prepare that just now.*$/, 'अभी यह तैयार नहीं हो पाया। कुछ भी भेजा या बदला नहीं गया है। थोड़ी देर में फिर कोशिश करें।'],
  [/^That is taking longer than it should.*$/, 'इसमें ज़रूरत से ज़्यादा समय लग रहा है। थोड़ी देर में फिर पूछिए।'],
  [/^You don't have access to that information\.$/, 'आपको यह जानकारी देखने की अनुमति नहीं है।'],
  [/^Would you like to see today's attendance.*$/, 'आज की उपस्थिति किसकी देखनी है — छात्रों की, शिक्षकों की, या दोनों की?'],
  [/^Which list do you want.*$/, 'कौन सी सूची चाहिए — अनुपस्थित छात्र या अनुपस्थित शिक्षक?'],
  [/^I couldn't find anyone named "(.+?)" in .*$/, (m) => `छात्र या शिक्षक रिकॉर्ड में "${m[1]}" नाम का कोई नहीं मिला। कृपया नाम की स्पेलिंग जाँचें या प्रवेश संख्या बताएँ।`],
  [/^Those figures don't agree: (.+?) I haven't changed anything.*$/, (m) => `ये आँकड़े आपस में मेल नहीं खाते: ${m[1]} मैंने कुछ नहीं बदला है — कृपया उपस्थिति की एंट्री जाँचें, या मुझसे दिन-वार रिकॉर्ड पूछें।`],
  [/^Here is what the records show:?$/, 'रिकॉर्ड के अनुसार:'],

  // Today's attendance
  [/^No attendance has been marked for any class yet today\.$/, 'आज अभी किसी कक्षा की उपस्थिति दर्ज नहीं हुई है।'],
  [/^Class (.+?): (\d+) present, (\d+) absent$/, (m) => `कक्षा ${m[1]}: ${m[2]} उपस्थित, ${m[3]} अनुपस्थित`],
  [/^(\d+)\/(\d+) teachers present today\.$/, (m) => `आज ${m[2]} में से ${m[1]} शिक्षक उपस्थित हैं।`],
  [/^Teachers: (\d+)\/(\d+) present\.$/, (m) => `शिक्षक: ${m[2]} में से ${m[1]} उपस्थित।`],

  // One person's attendance
  [/^(.+?) hasn't happened yet, so there is no attendance for it\.$/, (m) => `${when(m[1])} अभी आया नहीं है, इसलिए उसकी उपस्थिति नहीं है।`],
  [/^No class teacher is set for class (.+)\.$/, (m) => `कक्षा ${m[1]} के लिए कोई क्लास टीचर तय नहीं है।`],
  // Class set-up answers (class-info.data.ts)
  [/^(.+) is the class teacher of (\S+)\.$/, (m) => `कक्षा ${m[2]} के क्लास टीचर ${m[1]} हैं।`],
  [/^Class teachers of class (\S+):$/, (m) => `कक्षा ${m[1]} के क्लास टीचर:`],
  [/^No published timetable for class (.+) yet\.$/, (m) => `कक्षा ${m[1]} की समय सारणी अभी प्रकाशित नहीं हुई है।`],
  [/^Class (\S+) has no periods (today|on \w+)\.$/, (m) => `कक्षा ${m[1]} में ${onDay(m[2])} कोई पीरियड नहीं है।`],
  [/^Class (\S+) (today|on \w+):$/, (m) => `कक्षा ${m[1]} की समय सारणी (${m[2] === 'today' ? 'आज' : when(m[2].replace(/^on /, ''))}):`],
  [/^The timetable doesn't show who teaches (.+) in class (.+)\.$/, (m) => `समय सारणी में नहीं दिखता कि कक्षा ${m[2]} में ${m[1]} कौन पढ़ाता है।`],
  [/^(.+) teaches (.+) in class (\S+)\.$/, (m) => `कक्षा ${m[3]} में ${m[2]} ${m[1]} पढ़ाते हैं।`],
  [/^([A-Za-z][A-Za-z .]*) in class (\S+):$/, (m) => `कक्षा ${m[2]} में ${m[1]}:`],
  // Classes that haven't marked attendance (unmarked-classes.data.ts)
  [/^Today is a holiday, so no class needs to mark attendance\.$/, 'आज छुट्टी है, इसलिए किसी कक्षा को हाज़िरी नहीं लगानी है।'],
  [/^Every class has marked attendance today\.$/, 'आज सभी कक्षाओं की हाज़िरी लग चुकी है।'],
  [/^(\d+) class(?:es have| has) not marked attendance today:$/, (m) => `आज ${m[1]} कक्षाओं की हाज़िरी नहीं लगी है:`],
  [/^(\S+): no class teacher set$/, (m) => `${m[1]}: कोई क्लास टीचर तय नहीं`],
  [new RegExp(`^No attendance is recorded for (.+\\)) ${DAY}, so I can't say.*$`), (m) => `${onDay(m[2])} ${person(m[1])} की उपस्थिति दर्ज नहीं है, इसलिए नहीं कह सकते कि वे उपस्थित थे या नहीं।`],
  [new RegExp(`^Attendance hasn't been marked for (.+\\)) ${DAY} yet, so.*$`), (m) => `${onDay(m[2])} ${person(m[1])} की उपस्थिति अभी दर्ज नहीं हुई है, इसलिए नहीं कह सकते कि वे उपस्थित हैं या नहीं।`],
  [new RegExp(`^(.+\\)) (is|was) (present but late|present \\(marked late\\)|present for a half day|on approved leave|present|absent) ${DAY}(?:, checked in at (.+?))?\\.$`),
    (m) => `${person(m[1])} ${onDay(m[4])} ${PRESENCE[m[3]]} ${m[2] === 'is' ? 'हैं' : 'थे'}${m[5] ? `, ${m[5]} पर चेक-इन` : ''}।`],
  [/^Status on (\S+) \((.+)\): (.+)\.$/, (m) => `${m[1]} (${when(m[2])}) की स्थिति: ${PRESENCE[m[3]] ?? m[3]}।`],
  [/^Attendance has not been marked for this student on (\S+) \((.+)\) yet\.$/, (m) => `${m[1]} (${when(m[2])}) को इस छात्र की उपस्थिति अभी दर्ज नहीं हुई है।`],
  [/^No attendance was recorded in (.+); showing the (.+) instead\.$/, (m) => `इस अवधि (${when(m[1])}) में उपस्थिति दर्ज नहीं है; इसकी जगह ${when(m[2])} दिखाए गए हैं।`],
  [/^Opening (.+)'s report card \(class (.+), (.+)\)…$/, (m) => `${m[1]} का रिपोर्ट कार्ड खोल रहा हूँ (कक्षा ${m[2]}, ${m[3]})…`],

  // One student's fee for the month
  [/^No (\w+ \d{4}) fee has been added for (.+\))\.(?: Total outstanding: (\S+)\.)?$/, (m) => `${person(m[2])} के लिए ${when(m[1])} की कोई फीस नहीं जोड़ी गई है।${m[3] ? ` कुल बाकी: ${m[3]}।` : ''}`],
  [/^Yes, (.+\)) has paid the (\w+ \d{4}) fee \((\S+)\)\.(?: (\S+) is also outstanding on other fees\.)?$/, (m) => `हाँ, ${person(m[1])} की ${when(m[2])} की फीस जमा हो चुकी है (${m[3]})।${m[4] ? ` दूसरी फीस में ${m[4]} भी बाकी है।` : ''}`],
  [/^Partly\. (.+\)) has paid (\S+) of the (\w+ \d{4}) fee; (\S+) is still due\.(?: (\S+) is also outstanding on other fees\.)?$/, (m) => `आंशिक रूप से। ${person(m[1])} की ${when(m[3])} की फीस में से ${m[2]} जमा है; ${m[4]} अभी बाकी है।${m[5] ? ` दूसरी फीस में ${m[5]} भी बाकी है।` : ''}`],
  [/^No, (.+\)) has not paid the (\w+ \d{4}) fee\. (\S+) is due\.(?: (\S+) is also outstanding on other fees\.)?$/, (m) => `नहीं, ${person(m[1])} की ${when(m[2])} की फीस जमा नहीं हुई है। ${m[3]} बाकी है।${m[4] ? ` दूसरी फीस में ${m[4]} भी बाकी है।` : ''}`],

  // Which one? / not found
  [/^I couldn't find a student named "(.+)"\. Did you mean one of these\?$/, (m) => `"${m[1]}" नाम का छात्र नहीं मिला। क्या आपका मतलब इनमें से किसी से है?`],
  [/^I found (\d+) students matching "(.+)" in class (.+)\. Which one do you mean\?$/, (m) => `कक्षा ${m[3]} में "${m[2]}" नाम के ${m[1]} छात्र मिले। आप किसके बारे में पूछ रहे हैं?`],
  [/^I found (\d+) students matching "(.+)"\. Which one do you mean\?$/, (m) => `"${m[2]}" नाम के ${m[1]} छात्र मिले। आप किसके बारे में पूछ रहे हैं?`],
  [/^No student name was found in the question\..*$/, 'सवाल में किसी छात्र का नाम नहीं मिला। कृपया छात्र का नाम, प्रवेश संख्या या रोल नंबर बताएँ।'],
  [/^No student matching "(.+?)" was found.*$/, (m) => `"${m[1]}" नाम का कोई छात्र नहीं मिला। कृपया स्पेलिंग जाँचें या प्रवेश संख्या बताएँ।`],
  [/^No teacher matching "(.+)" was found\.$/, (m) => `"${m[1]}" नाम का कोई शिक्षक नहीं मिला।`],
  [/^No teacher name was found in the question\..*$/, 'सवाल में किसी शिक्षक का नाम नहीं मिला। कृपया शिक्षक का नाम बताएँ।'],
  [/^Several teachers match.*$/, 'इस नाम के कई शिक्षक हैं — कृपया बताएँ कौन से।'],
  [/^Period (\S+) does not exist\. This school has (\d+) periods\.$/, (m) => `पीरियड ${m[1]} नहीं है। इस स्कूल में ${m[2]} पीरियड हैं।`],

  // Notes under a list
  [/^Showing the first (\d+) of (\d+)\b.*$/, (m) => `${m[2]} में से पहले ${m[1]} दिखाए गए हैं।`],
  [/^No marks found for this filter\.$/, 'इसके लिए कोई अंक नहीं मिले।'],
  [/^No academic plans found for this filter\.$/, 'इसके लिए कोई अकादमिक प्लान नहीं मिला।'],
  [/^No behaviou?r records in the last 30 days\.$/, 'पिछले 30 दिनों में कोई व्यवहार रिकॉर्ड नहीं है।'],
  [/^No vehicles are set up.*$/, 'परिवहन मॉड्यूल में अभी कोई वाहन नहीं जोड़ा गया है।'],
  [/^No salary records exist for (.+) yet\.$/, (m) => `${when(m[1])} के लिए अभी कोई वेतन रिकॉर्ड नहीं है।`],
  [/^No expenses have been recorded this month\.$/, 'इस महीने कोई खर्च दर्ज नहीं हुआ है।'],
  [/^Ticks may still come in later in the day\.$/, 'दिन में बाद में और टिक आ सकते हैं।'],
  [/^No teacher has a lesson planned for today.*$/, 'अकादमिक प्लान में आज के लिए किसी शिक्षक का पाठ तय नहीं है।'],
  [/^Days with no attendance marked.*$/, 'जिन दिनों उपस्थिति दर्ज नहीं हुई (रविवार, छुट्टियाँ), वे सूची में नहीं हैं।'],
  [/^No attendance has been marked in the last 14 days\.$/, 'पिछले 14 दिनों में कोई उपस्थिति दर्ज नहीं हुई है।'],
  [/^Teachers on approved leave are excluded\.$/, 'स्वीकृत छुट्टी वाले शिक्षक शामिल नहीं हैं।'],
  [/^Sundays and holidays naturally have no homework\.$/, 'रविवार और छुट्टियों में होमवर्क नहीं होता।'],
  [/^The system tracks candidates per position.*$/, 'ये वे पद हैं जिनके लिए अभी उम्मीदवार प्रक्रिया में हैं।'],

  // Alerts
  [/^Not checked just now, please ask again in a moment: (.+)\.$/, (m) => `अभी इनकी जाँच नहीं हो पाई, थोड़ी देर में फिर पूछिए: ${m[1].split(', ').map((x) => CHECKS[x] ?? x).join(', ')}।`],
  [/^Nothing needs your attention right now\.$/, 'अभी ऐसा कुछ नहीं है जिस पर आपका ध्यान चाहिए।'],
  [/^(\d+) things? needs? your attention:$/, (m) => `${m[1]} बातों पर आपका ध्यान चाहिए:`],
  [/^URGENT$/, 'ज़रूरी'], [/^TO CHECK$/, 'देखने लायक'],
  [/^(\d+) periods? today (?:has|have) no teacher.*$/, (m) => `आज ${m[1]} पीरियड में शिक्षक नहीं है (छुट्टी या अनुपस्थिति) — सब्स्टीट्यूट लगाइए।`],
  [/^Student attendance today is only (\d+)%\.$/, (m) => `आज छात्र उपस्थिति केवल ${m[1]}% है।`],
  [/^(\d+) exams? starting within 2 days: (.+)\.$/, (m) => `2 दिन के अंदर ${m[1]} परीक्षा शुरू: ${m[2]}।`],
  [/^(\d+) leave requests? for today or tomorrow still needs? your decision\.$/, (m) => `आज या कल की ${m[1]} छुट्टी के अनुरोध पर आपका निर्णय बाकी है।`],
  [/^(\d+) leave requests? ha(?:s|ve) been waiting more than 2 days\.$/, (m) => `${m[1]} छुट्टी अनुरोध 2 दिन से ज़्यादा समय से बाकी हैं।`],
  [/^(\d+) mock tests? waiting for your approval\.$/, (m) => `${m[1]} मॉक टेस्ट आपकी स्वीकृति के लिए बाकी हैं।`],
  [/^(\d+) urgent\/high-priority maintenance requests? .*$/, (m) => `${m[1]} ज़रूरी मरम्मत अनुरोध अभी खुले हैं।`],
  [/^(\d+) admission follow-ups? w(?:as|ere) missed\.$/, (m) => `${m[1]} प्रवेश फॉलो-अप छूट गए।`],
  [/^(\d+) inventory items? (?:is|are) at or below minimum stock\.$/, (m) => `${m[1]} सामान का स्टॉक न्यूनतम या उससे कम है।`],

  // Morning briefing
  [/^Daily briefing for (.+)$/, (m) => `${m[1]} की दैनिक ब्रीफिंग`],
  [/^NEEDS ATTENTION$/, 'ध्यान दें'], [/^ATTENDANCE$/, 'उपस्थिति'], [/^FEES$/, 'फीस'], [/^NEEDS YOUR DECISION$/, 'आपके निर्णय के लिए'],
  [/^ACADEMICS$/, 'पढ़ाई'], [/^FRONT OFFICE AND OPERATIONS$/, 'फ्रंट ऑफिस और संचालन'],
  [/^Students: (\d+)\/(\d+) present \((\d+)%\), (\d+) absent\.$/, (m) => `छात्र: ${m[2]} में से ${m[1]} उपस्थित (${m[3]}%), ${m[4]} अनुपस्थित।`],
  [/^Students: attendance has not been marked yet today\.$/, 'छात्र: आज अभी उपस्थिति दर्ज नहीं हुई है।'],
  [/^Students: could not be loaded\.$/, 'छात्र: जानकारी नहीं मिल पाई।'], [/^Teachers: could not be loaded\.$/, 'शिक्षक: जानकारी नहीं मिल पाई।'],
  [/^Could not be loaded\.$/, 'जानकारी नहीं मिल पाई।'],
  [/^Teachers: (\d+)\/(\d+) present, (\d+) not checked in\.$/, (m) => `शिक्षक: ${m[2]} में से ${m[1]} उपस्थित, ${m[3]} ने चेक-इन नहीं किया।`],
  [/^On approved leave: today (.+); tomorrow (.+)\.$/, (m) => `स्वीकृत छुट्टी पर: आज ${m[1] === 'nobody' ? 'कोई नहीं' : m[1]}; कल ${m[2] === 'nobody' ? 'कोई नहीं' : m[2]}।`],
  [/^Collected today (\S+) \((\d+) payments?\); this month (\S+)\.$/, (m) => `आज जमा ${m[1]} (${m[2]} भुगतान); इस महीने ${m[3]}।`],
  [/^\d+ leave requests?, .*$|^\d+ mock tests? to approve.*$/, (m) => m[0]
    .replace(/(\d+) leave requests?/, '$1 छुट्टी अनुरोध').replace(/(\d+) mock tests? to approve/, '$1 मॉक टेस्ट स्वीकृति के लिए')
    .replace(/(\d+) purchase requests?/, '$1 खरीद अनुरोध').replace(/(\d+) expenses?/, '$1 खर्च').replace(/\.$/, '।')],
  [/^(\d+) exams? with marks not yet entered: (.+)\.$/, (m) => `${m[1]} परीक्षाओं के अंक अभी दर्ज नहीं हुए: ${m[2]}।`],
  [/^No exams are waiting for marks entry\.$/, 'किसी परीक्षा के अंक दर्ज होने बाकी नहीं हैं।'],
  [/^Visitors today: (\d+)(?:, waiting now: (.+))?\.$/, (m) => `आज के आगंतुक: ${m[1]}${m[2] ? `, अभी प्रतीक्षा में: ${m[2]}` : ''}।`],
  [/^Admission follow-ups due or missed: (\d+) \((\d+) missed\)\.$/, (m) => `बाकी या छूटे प्रवेश फॉलो-अप: ${m[1]} (${m[2]} छूटे)।`],
  [/^Open maintenance requests: (\d+) \((\d+) urgent\/high\)\.$/, (m) => `खुले मरम्मत अनुरोध: ${m[1]} (${m[2]} ज़रूरी)।`],
  [/^Next event: (.+) on (\S+)\.$/, (m) => `अगला कार्यक्रम: ${m[1]}, ${m[2]} को।`],
  [/^No upcoming events in the next 60 days\.$/, 'अगले 60 दिनों में कोई कार्यक्रम नहीं है।'],
];

const HAS_HINDI = /[ऀ-ॿ]/;

function hindiLine(line: string): string {
  const [, lead, body] = /^(\s*(?:- )?)(.*)$/.exec(line)!;
  for (const [re, to] of RULES) {
    const m = re.exec(body);
    if (m) return lead + (typeof to === 'string' ? to : to(m));
  }
  // A Hindi template that carries an English period label: "उपस्थिति (last 30 days, …)".
  return HAS_HINDI.test(body) ? lead + PERIODS.reduce((t, [re, w]) => t.replace(re, w), body) : line;
}

/** Tappable answers. Each is something the router understands when it is sent back. */
const CHIPS: Record<string, string> = {
  Students: 'छात्र', Teachers: 'शिक्षक', Both: 'दोनों',
  'Absent students today': 'आज अनुपस्थित छात्र कौन हैं', 'Absent teachers today': 'आज अनुपस्थित शिक्षक कौन हैं',
  'Remind them': 'याद दिलाओ',
  "Today's attendance": 'आज की उपस्थिति', 'Fee summary': 'फीस का सारांश', 'Pending leave requests': 'बाकी छुट्टी अनुरोध', 'Upcoming exams': 'आगामी परीक्षा',
};
const hindiChip = (c: string) => CHIPS[c] ?? c
  .replace(/ class (\S+)/, ' कक्षा $1').replace(/ attendance\b/, ' उपस्थिति').replace(/ marks\b/, ' अंक').replace(/ fees\b/, ' फीस').replace(/ today$/, ' आज');

/** Puts whatever English is left in a reply into the person's language, and says which language that is. */
export function localiseReply<R extends { type: string }>(result: R, lang: ReplyLang): R & { lang: ReplyLang } {
  const out = { ...result, lang } as R & { lang: ReplyLang; reply?: string; quickReplies?: string[] };
  if (lang === 'hi') {
    if (out.reply) out.reply = out.reply.split('\n').map(hindiLine).join('\n');
    if (out.quickReplies) out.quickReplies = out.quickReplies.map(hindiChip);
  }
  return out;
}
