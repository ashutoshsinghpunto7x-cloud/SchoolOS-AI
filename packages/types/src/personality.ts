// ── Personality & Growth survey (qualitative, bi-monthly, class-teacher observed) ──
//
// Deliberately NOT a score: nothing here is graded or ranked. Every answer is an
// observation ("very shy" … "hyper-active"), and a quiet child is as fine as an
// active one. Each class band gets its own question set (different counts), the
// text is Hindi-first with an English twin, and some options carry a gentle
// "habit to nurture" tip that feeds the parent/teacher report.

export type PersonalityBand = 'early' | 'lower' | 'upper' | 'middle' | 'senior';

export const PERSONALITY_BANDS: { id: PersonalityBand; hi: string; en: string }[] = [
  { id: 'early',  hi: 'नर्सरी – यूकेजी', en: 'Nursery – UKG' },
  { id: 'lower',  hi: 'कक्षा 1–2',       en: 'Class 1–2' },
  { id: 'upper',  hi: 'कक्षा 3–5',       en: 'Class 3–5' },
  { id: 'middle', hi: 'कक्षा 6–8',       en: 'Class 6–8' },
  { id: 'senior', hi: 'कक्षा 9–12',      en: 'Class 9–12' },
];

export type PersonalityDomain = 'nature' | 'social' | 'emotional' | 'learning' | 'activities' | 'food' | 'character';

export const PERSONALITY_DOMAINS: { id: PersonalityDomain; hi: string; en: string; color: string }[] = [
  { id: 'nature',     hi: 'स्वभाव',            en: 'Nature',               color: '#6366f1' },
  { id: 'social',     hi: 'मेल-जोल',           en: 'Social',               color: '#0ea5e9' },
  { id: 'emotional',  hi: 'भावनाएँ',           en: 'Emotions',             color: '#ec4899' },
  { id: 'learning',   hi: 'सीखने का तरीका',    en: 'Learning style',       color: '#14b8a6' },
  { id: 'activities', hi: 'रुचि व गतिविधियाँ',  en: 'Interests & activities', color: '#f59e0b' },
  { id: 'food',       hi: 'खान-पान',           en: 'Food habits',          color: '#84cc16' },
  { id: 'character',  hi: 'आदतें व मूल्य',      en: 'Habits & values',      color: '#8b5cf6' },
];

/** spectrum = ordered line (low → high), choice = pick one, multi = pick any. */
export type PersonalityAnswerKind = 'spectrum' | 'choice' | 'multi';

export interface PersonalityOption {
  /** Stable id = 1-based position in the original list. */
  id: string;
  hi: string;
  en: string;
  /** Gentle "habit to nurture" tip surfaced in the report when this option is chosen. */
  tipHi?: string;
  tipEn?: string;
}

export interface PersonalityQuestion {
  id: string;
  domain: PersonalityDomain;
  kind: PersonalityAnswerKind;
  /** `{n}` is replaced with the student's first name. Hindi phrasing is gender-neutral. */
  hi: string;
  en: string;
  options: PersonalityOption[];
}

type OptIn = string | [hi: string, en: string] | [hi: string, en: string, tipHi: string, tipEn: string];

const toOptions = (list: OptIn[]): PersonalityOption[] =>
  list.map((o, i) => {
    const [hi, en, tipHi, tipEn] = Array.isArray(o) ? o : [o, o];
    return { id: String(i + 1), hi, en, ...(tipHi ? { tipHi, tipEn } : {}) };
  });

const Q = (
  id: string, domain: PersonalityDomain, kind: PersonalityAnswerKind, hi: string, en: string, opts: OptIn[],
): PersonalityQuestion => ({ id, domain, kind, hi, en, options: toOptions(opts) });

const BANK: PersonalityQuestion[] = [
  // ── Nature ──
  Q('N1', 'nature', 'spectrum', 'कक्षा में {n} का सामान्य स्वभाव', "{n}'s general nature in class", [
    ['बहुत संकोची', 'Very shy', 'छोटे समूह में बोलने के छोटे-छोटे मौके दें; ज़बरदस्ती न करें, हर कोशिश की सराहना करें।', 'Give small chances to speak in a small group; never force, and praise every attempt.'],
    ['शांत', 'Quiet'],
    ['संतुलित', 'Balanced'],
    ['सक्रिय', 'Active'],
    ['बहुत ऊर्जावान', 'Hyper-active', 'ऊर्जा को खेल, दौड़-भाग या रचनात्मक काम की ओर मोड़ें; पढ़ाई के बीच छोटे ब्रेक दें।', 'Channel the energy into play, movement or creative work; give short breaks between study.'],
  ]),
  Q('N2', 'nature', 'spectrum', 'बातचीत में {n}', '{n} in conversation', [
    ['बहुत कम बोलना', 'Speaks very little'],
    ['कम बोलना', 'Speaks less'],
    ['संतुलित', 'Balanced'],
    ['बातचीत पसंद', 'Likes to talk'],
    ['बहुत बातूनी', 'Very talkative', 'सुनने की आदत और अपनी बारी का इंतज़ार करना खेल-खेल में सिखाएँ।', 'Practise listening and waiting for a turn through games.'],
  ]),
  Q('N3', 'nature', 'spectrum', 'काम करने के तरीके में {n}', '{n} while working', [
    ['हर कदम पर मदद चाहिए', 'Needs help at every step', 'छोटे काम अकेले करने दें और पूरा होने पर सराहना करें, ताकि स्वतंत्रता बढ़े।', 'Let them do small tasks alone and appreciate completion to build independence.'],
    ['अक्सर मार्गदर्शन चाहिए', 'Often needs guidance'],
    ['कभी-कभी मदद', 'Sometimes needs help'],
    ['अधिकतर स्वतंत्र', 'Mostly independent'],
    ['पूरी तरह स्वतंत्र', 'Fully independent'],
  ]),
  Q('N4', 'nature', 'spectrum', 'नई चीज़ों और नए माहौल के प्रति {n}', '{n} towards new things and places', [
    ['बहुत संकोची', 'Very hesitant', 'नई चीज़ों से पहले से परिचय कराएँ और साथ रहकर धीरे-धीरे आगे बढ़ाएँ।', 'Introduce new things beforehand and stay alongside while they warm up.'],
    ['सतर्क', 'Cautious'],
    ['सहज', 'Comfortable'],
    ['उत्सुक', 'Curious'],
    ['बेहद उत्साही', 'Eager to dive in'],
  ]),

  // ── Social ──
  Q('S1', 'social', 'spectrum', 'दोस्ती और मेल-जोल में {n}', '{n} with friends and mixing', [
    ['अकेले रहना पसंद', 'Prefers being alone'],
    ['एक-दो करीबी दोस्त', 'One or two close friends'],
    ['संतुलित', 'Balanced'],
    ['कई दोस्त', 'Many friends'],
    ['सबके साथ सहज', 'Easy with everyone'],
  ]),
  Q('S2', 'social', 'choice', 'खेल/समूह में {n} की भूमिका', "{n}'s role in play/groups", [
    ['नेतृत्व करने वाली', 'Takes the lead'],
    ['सक्रिय सदस्य', 'Active member'],
    ['सहयोगी', 'Supporter'],
    ['अलग रहकर देखना पसंद', 'Likes to watch from the side', 'साथी के साथ छोटे खेल में जोड़ें; धीरे-धीरे समूह बढ़ाएँ।', 'Pair with one friend for a small game, then widen the group slowly.'],
    ['अपनी धुन में', 'In their own world'],
  ]),
  Q('S3', 'social', 'choice', 'झगड़े या असहमति में {n} आम तौर पर', 'In a conflict, {n} usually', [
    ['चुप रह जाता है', 'Goes quiet', 'अपनी बात शांति से कहने के वाक्य सिखाएँ — "मुझे यह अच्छा नहीं लगा।"', 'Teach calm sentences to speak up — "I did not like that."'],
    ['शिक्षक को बताता है', 'Tells the teacher'],
    ['खुद सुलझाने की कोशिश', 'Tries to settle it'],
    ['अपनी बात मज़बूती से रखता है', 'Stands firm'],
    ['जल्दी उत्तेजित हो जाता है', 'Gets worked up quickly', 'गुस्से में 10 तक गिनना या गहरी साँस लेना जैसी शांत होने की आदत सिखाएँ।', 'Teach a cool-down habit such as counting to 10 or a deep breath.'],
  ]),
  Q('S4', 'social', 'spectrum', 'दूसरों की मदद करने में {n}', '{n} in helping others', [
    ['विरले ही', 'Rarely'],
    ['कभी-कभी', 'Sometimes'],
    ['अक्सर', 'Often'],
    ['अधिकतर', 'Most of the time'],
    ['हमेशा', 'Always'],
  ]),

  // ── Emotions ──
  Q('E1', 'emotional', 'choice', '{n} का सामान्य मिज़ाज', "{n}'s usual mood", [
    ['प्रसन्नचित्त', 'Cheerful'],
    ['शांत-स्थिर', 'Calm and steady'],
    ['भावुक/संवेदनशील', 'Sensitive'],
    ['कभी हँसी-मज़ाक, कभी गंभीर', 'Playful at times, serious at times'],
    ['अक्सर गुमसुम', 'Often withdrawn', 'घर पर रोज़ 10 मिनट बिना टोके बातचीत का समय रखें।', 'Keep 10 minutes of relaxed, no-judgement talk at home every day.'],
  ]),
  Q('E2', 'emotional', 'spectrum', 'निराशा या हार में {n}', '{n} when disappointed or after a loss', [
    ['तुरंत परेशान', 'Upset immediately', 'हार को सीख की तरह बात करें और छोटी जीतें गिनवाएँ।', 'Talk about setbacks as learning and count the small wins.'],
    ['परेशान, संभलने में समय', 'Upset, takes time to recover'],
    ['संतुलित', 'Balanced'],
    ['जल्दी संभल जाना', 'Recovers quickly'],
    ['हँसकर आगे बढ़ना', 'Laughs it off and moves on'],
  ]),
  Q('E3', 'emotional', 'choice', 'अपनी भावनाएँ बताने का {n} का तरीका', 'How {n} shows feelings', [
    ['बोलकर', 'By talking'],
    ['चित्र/खेल के ज़रिए', 'Through drawing/play'],
    ['रोकर या गुस्से में', 'Crying or anger', 'भावनाओं के नाम बताना सिखाएँ — खुश, उदास, गुस्सा, डर।', 'Help name feelings — happy, sad, angry, scared.'],
    ['चुपचाप रखना', 'Keeps them inside', 'चित्र बनाने या कहानी के किरदारों के बहाने भावनाओं पर बात करें।', 'Talk about feelings through drawing or story characters.'],
    ['गले लगकर/स्पर्श से', 'Through hugs / touch'],
  ]),
  Q('E4', 'emotional', 'spectrum', 'सबके सामने बोलने में {n}', '{n} when speaking in front of others', [
    ['बहुत संकोच', 'Very hesitant', 'घर पर शीशे के सामने या परिवार के सामने 2 मिनट बोलने का अभ्यास कराएँ।', 'Practise 2-minute talks at home in front of a mirror or family.'],
    ['संकोच, पर कोशिश', 'Hesitant but tries'],
    ['सहज', 'Comfortable'],
    ['आत्मविश्वासी', 'Confident'],
    ['मंच पसंद', 'Loves the stage'],
  ]),

  // ── Learning ──
  Q('L1', 'learning', 'multi', '{n} सबसे अच्छा कैसे सीखता है (एक से अधिक चुन सकते हैं)', 'How {n} learns best (pick any)', [
    ['देखकर (चित्र/वीडियो)', 'By seeing (pictures/video)'],
    ['सुनकर (कहानी/चर्चा)', 'By listening (stories/discussion)'],
    ['करके (प्रयोग/हाथ से)', 'By doing (experiments/hands-on)'],
    ['दोहराकर/लिखकर', 'By repeating / writing'],
  ]),
  Q('L2', 'learning', 'spectrum', 'ध्यान टिकाने में {n}', '{n} in holding attention', [
    ['कुछ ही मिनट', 'Only a few minutes', 'काम छोटे हिस्सों में बाँटें और हर हिस्से के बाद छोटा ब्रेक दें।', 'Break work into small chunks with a short break after each.'],
    ['थोड़ी देर', 'A short while'],
    ['सामान्य', 'Typical'],
    ['काफ़ी देर', 'For a good while'],
    ['लंबे समय तक मग्न', 'Absorbed for long'],
  ]),
  Q('L3', 'learning', 'spectrum', 'जिज्ञासा में {n}', '{n} in curiosity', [
    ['चुपचाप सुनना', 'Listens quietly'],
    ['कभी-कभी प्रश्न', 'Occasional questions'],
    ['प्रश्न पूछना', 'Asks questions'],
    ['बहुत प्रश्न', 'Many questions'],
    ['हर बात पर "क्यों?"', 'A "why?" for everything'],
  ]),
  Q('L4', 'learning', 'spectrum', 'काम की गति में {n}', "{n}'s working pace", [
    ['धीरे और गहराई से', 'Slow and deep'],
    ['सधी हुई', 'Steady'],
    ['संतुलित', 'Balanced'],
    ['तेज़', 'Quick'],
    ['बहुत तेज़, जल्दबाज़ी में', 'Very fast, rushed', 'काम पूरा करके एक बार दोबारा जाँचने की आदत बनाएँ।', 'Build the habit of re-checking work once it is done.'],
  ]),
  Q('L5', 'learning', 'spectrum', 'सोचने के ढंग में {n}', "{n}'s thinking style", [
    ['तर्क और तथ्य पसंद', 'Logic and facts'],
    ['अधिकतर तर्कसंगत', 'Mostly logical'],
    ['संतुलित', 'Balanced'],
    ['अधिकतर कल्पनाशील', 'Mostly imaginative'],
    ['बहुत कल्पनाशील', 'Very imaginative'],
  ]),
  Q('L6', 'learning', 'multi', 'कक्षा में {n} को सबसे ज़्यादा क्या पसंद है', 'What {n} enjoys most in class', [
    ['कहानी सुनना', 'Listening to stories'],
    ['गाना/कविता', 'Songs and rhymes'],
    ['चित्र/रंग भरना', 'Drawing and colouring'],
    ['खेलना/ब्लॉक्स', 'Play and blocks'],
    ['गिनती/पहेलियाँ', 'Counting and puzzles'],
  ]),
  Q('L7', 'learning', 'spectrum', 'अपनी चीज़ों और गृहकार्य की ज़िम्मेदारी में {n}', '{n} in owning belongings and homework', [
    ['हर बार याद दिलाना पड़ता है', 'Needs reminding every time', 'बैग और होमवर्क की छोटी चेकलिस्ट बनवाएँ ताकि खुद याद रख सके।', 'Make a small bag/homework checklist so they remember on their own.'],
    ['अक्सर याद दिलाना', 'Often needs a reminder'],
    ['कभी-कभी', 'Sometimes'],
    ['अधिकतर स्वयं', 'Mostly on their own'],
    ['हमेशा स्वयं', 'Always on their own'],
  ]),
  Q('L8', 'learning', 'spectrum', 'समय-प्रबंधन में {n}', '{n} in managing time', [
    ['काम अक्सर अंत तक टलता है', 'Tasks often slip to the last minute', 'हफ़्ते की एक सरल योजना बनवाएँ और रोज़ का एक लक्ष्य तय करें।', 'Make a simple weekly plan with one clear goal per day.'],
    ['कभी-कभी देर', 'Sometimes late'],
    ['सामान्य', 'Typical'],
    ['अधिकतर समय पर', 'Mostly on time'],
    ['पहले से योजना बनाना', 'Plans ahead'],
  ]),
  Q('L9', 'learning', 'multi', 'किन विषयों में {n} की रुचि सबसे ज़्यादा दिखती है', 'Subjects {n} is most drawn to', [
    ['भाषा/साहित्य', 'Language / literature'],
    ['गणित', 'Maths'],
    ['विज्ञान', 'Science'],
    ['सामाजिक विज्ञान', 'Social science'],
    ['कला/संगीत', 'Art / music'],
    ['कंप्यूटर', 'Computers'],
    ['खेल', 'Sports'],
  ]),

  // ── Interests & co-curricular ──
  Q('A1', 'activities', 'multi', '{n} किन गतिविधियों में रुचि लेता है (एक से अधिक चुन सकते हैं)', 'Activities {n} is drawn to (pick any)', [
    ['खेल-कूद', 'Sports'],
    ['संगीत/गायन', 'Music / singing'],
    ['नृत्य', 'Dance'],
    ['चित्रकला/शिल्प', 'Art / craft'],
    ['नाटक/अभिनय', 'Drama'],
    ['कहानी/कविता/वाद-विवाद', 'Story / poetry / debate'],
    ['विज्ञान/प्रयोग', 'Science / experiments'],
    ['कंप्यूटर/तकनीक', 'Computers / tech'],
    ['बागवानी/प्रकृति', 'Gardening / nature'],
  ]),
  Q('A2', 'activities', 'choice', 'सह-पाठ्यक्रम गतिविधियों में {n} की भागीदारी', "{n}'s participation in co-curricular activities", [
    ['आगे बढ़कर नेतृत्व', 'Steps up to lead'],
    ['उत्साह से भाग लेना', 'Joins in eagerly'],
    ['कहने पर भाग लेना', 'Joins when asked'],
    ['देखना पसंद', 'Prefers to watch'],
    ['झिझक, प्रोत्साहन चाहिए', 'Hesitant, needs encouragement', 'एक गतिविधि चुनकर उसमें छोटा, सुरक्षित मौका दें और प्रशंसा करें।', 'Pick one activity and give a small, safe chance with plenty of praise.'],
  ]),
  Q('A3', 'activities', 'spectrum', 'खेल-कूद और शारीरिक गतिविधि में {n}', '{n} in sports and physical play', [
    ['बहुत कम रुचि', 'Very little interest', 'रोज़ 30 मिनट खुली हवा में पसंदीदा खेल का समय बनाएँ।', 'Set aside 30 minutes of outdoor play daily around a game they like.'],
    ['कम रुचि', 'Less interested'],
    ['संतुलित', 'Balanced'],
    ['अच्छी रुचि', 'Keen'],
    ['बहुत रुचि', 'Very keen'],
  ]),
  Q('A5', 'activities', 'spectrum', 'कार्यक्रमों/प्रतियोगिताओं में {n} की भागीदारी', "{n}'s taking part in events and competitions", [
    ['अभी तक नहीं', 'Not yet'],
    ['कभी-कभी', 'Sometimes'],
    ['अक्सर', 'Often'],
    ['हर अवसर पर', 'Every chance'],
  ]),

  // ── Food habits (smaller classes) ──
  Q('F1', 'food', 'spectrum', 'खाने के प्रति {n} की रुचि', "{n}'s interest in food", [
    ['बहुत कम खाना', 'Eats very little', 'छोटे-छोटे भोजन और स्नैक्स दें; खाने के समय पर दबाव न बनाएँ।', 'Offer small meals and snacks; avoid pressure at mealtimes.'],
    ['थोड़ा-थोड़ा', 'Little by little'],
    ['सामान्य', 'Typical'],
    ['अच्छा खाना', 'Eats well'],
    ['बहुत चाव से', 'Eats with great relish'],
  ]),
  Q('F2', 'food', 'choice', 'टिफ़िन में {n} आम तौर पर', 'With the tiffin, {n} usually', [
    ['पूरा खत्म करना', 'Finishes it'],
    ['आधा खत्म करना', 'Finishes half', 'टिफ़िन की मात्रा थोड़ी कम और पसंदीदा चीज़ के साथ रखें।', 'Pack a slightly smaller portion with a favourite item.'],
    ['थोड़ा चखना', 'Only tastes it'],
    ['दोस्तों में बाँट देना', 'Shares it all out'],
    ['अक्सर वापस आता है', 'Often comes back', 'बच्चे को टिफ़िन चुनने/पैक करने में शामिल करें।', 'Involve the child in choosing and packing the tiffin.'],
  ]),
  Q('F3', 'food', 'spectrum', 'नए या अलग खाने के प्रति {n}', '{n} towards new or different food', [
    ['सिर्फ़ पसंदीदा', 'Only favourites', 'नया खाना बहुत थोड़ी मात्रा में, बार-बार और बिना दबाव के दें।', 'Offer new food in tiny amounts, repeatedly and without pressure.'],
    ['ज़्यादातर पसंदीदा', 'Mostly favourites'],
    ['थोड़ा-बहुत नया', 'A little new'],
    ['नया आज़माना पसंद', 'Likes trying new'],
    ['सब कुछ खाना', 'Eats everything'],
  ]),
  Q('F4', 'food', 'multi', 'टिफ़िन में {n} को अक्सर क्या पसंद आता है', 'What {n} usually likes in the tiffin', [
    ['फल', 'Fruit'],
    ['हरी सब्ज़ियाँ', 'Green vegetables'],
    ['रोटी/पराठा', 'Roti / paratha'],
    ['चावल/पुलाव', 'Rice / pulao'],
    ['दाल/पनीर', 'Dal / paneer'],
    ['सैंडविच/नूडल्स', 'Sandwich / noodles'],
    ['बिस्कुट/नमकीन/मिठाई', 'Biscuits / namkeen / sweets'],
  ]),
  Q('F5', 'food', 'spectrum', 'खाना खाने में {n}', '{n} while eating', [
    ['पूरी तरह दूसरों पर निर्भर', 'Fully dependent on others', 'छोटे-छोटे निवाले खुद उठाने का अभ्यास कराएँ और सराहना करें।', 'Let them practise picking up small bites themselves and praise it.'],
    ['अधिकतर मदद से', 'Mostly with help'],
    ['थोड़ी मदद से', 'With a little help'],
    ['अधिकतर स्वयं', 'Mostly alone'],
    ['पूरी तरह स्वयं', 'Fully alone'],
  ]),
  Q('F6', 'food', 'spectrum', 'पानी पीने की आदत में {n}', "{n}'s water-drinking habit", [
    ['याद दिलाना पड़ता है', 'Needs reminding', 'बोतल नज़र के सामने रखें और घंटे-घंटे पर पानी का समय तय करें।', 'Keep the bottle in sight and set a sip-time every hour.'],
    ['कभी-कभी', 'Sometimes'],
    ['अधिकतर', 'Most of the time'],
    ['स्वयं नियमित', 'Regular on their own'],
  ]),

  // ── Habits & values ──
  Q('C1', 'character', 'spectrum', 'नियमों के प्रति {n} का रुख', "{n}'s attitude to rules", [
    ['अपने ढंग से चलना', 'Goes their own way'],
    ['कभी-कभी याद दिलाना', 'Sometimes needs reminding'],
    ['सामान्यतः पालन', 'Generally follows'],
    ['सख़्ती से पालन', 'Follows strictly'],
    ['अत्यंत अनुशासित', 'Highly disciplined'],
  ]),
  Q('C2', 'character', 'spectrum', 'पहल और नेतृत्व में {n}', '{n} in initiative and leadership', [
    ['पीछे रहना पसंद', 'Prefers to stay back'],
    ['कहने पर आगे', 'Steps up when asked'],
    ['कभी-कभी पहल', 'Sometimes takes initiative'],
    ['अक्सर पहल', 'Often takes initiative'],
    ['स्वाभाविक नेतृत्व', 'A natural leader'],
  ]),
  Q('C3', 'character', 'spectrum', 'दूसरों की भावनाओं के प्रति {n}', "{n} towards others' feelings", [
    ['अपने में मग्न', 'Wrapped up in own world'],
    ['कभी-कभी ध्यान', 'Sometimes notices'],
    ['अक्सर ख्याल', 'Often considerate'],
    ['हमेशा संवेदनशील', 'Always sensitive'],
  ]),
  Q('C4', 'character', 'choice', 'पढ़ाई के दबाव/परीक्षा के समय {n}', 'Under study or exam pressure, {n}', [
    ['शांत रहता है', 'Stays calm'],
    ['घबरा जाता है', 'Gets anxious', 'तैयारी को रोज़ के छोटे हिस्सों में बाँटें; नींद और खेल का समय बनाए रखें।', 'Split preparation into small daily parts; protect sleep and play time.'],
    ['अतिरिक्त मेहनत करता है', 'Works extra hard'],
    ['काम टालता है', 'Puts things off'],
    ['दोस्तों/शिक्षक से बात करता है', 'Talks to friends / teacher'],
  ]),
  Q('C5', 'character', 'multi', '{n} का भविष्य के प्रति रुझान (जैसा अभी दिखता है)', "{n}'s leanings for the future (as seen now)", [
    ['विज्ञान/इंजीनियरिंग', 'Science / engineering'],
    ['चिकित्सा', 'Medicine'],
    ['वाणिज्य/व्यापार', 'Commerce / business'],
    ['कला/रचनात्मक क्षेत्र', 'Arts / creative fields'],
    ['खेल', 'Sports'],
    ['सेवा/समाज', 'Service / society'],
    ['अभी स्पष्ट नहीं', 'Not clear yet'],
  ]),
];

/** Which questions each class band is asked. Counts differ on purpose. */
const BAND_QUESTIONS: Record<PersonalityBand, string[]> = {
  early:  ['N1', 'N2', 'N4', 'S1', 'S2', 'E1', 'E3', 'L2', 'L6', 'A1', 'A2', 'A3', 'F1', 'F2', 'F3', 'F5', 'F6'],
  lower:  ['N1', 'N2', 'N3', 'S1', 'S3', 'E1', 'E2', 'L2', 'L3', 'L7', 'A1', 'A2', 'A3', 'F1', 'F2', 'F3', 'F6'],
  upper:  ['N1', 'N3', 'S1', 'S3', 'S4', 'E2', 'E4', 'L1', 'L2', 'L3', 'L4', 'L7', 'A1', 'A2', 'A5', 'F2'],
  middle: ['N1', 'N3', 'S1', 'S3', 'E2', 'E4', 'L1', 'L5', 'L8', 'L9', 'A1', 'A2', 'C2', 'C3'],
  senior: ['N1', 'S3', 'E2', 'L1', 'L8', 'L9', 'A1', 'A2', 'C2', 'C3', 'C4', 'C5'],
};

const QUESTION_BY_ID = new Map(BANK.map((q) => [q.id, q]));

export function personalityQuestionsForBand(band: PersonalityBand): PersonalityQuestion[] {
  return BAND_QUESTIONS[band].map((id) => QUESTION_BY_ID.get(id)!).filter(Boolean);
}

export function personalityQuestionById(id: string): PersonalityQuestion | undefined {
  return QUESTION_BY_ID.get(id);
}

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

/** Maps any class name ("Nursery", "UKG", "6", "Class VI", "9th") to its question band. */
export function personalityBandForClass(className: string): PersonalityBand {
  const raw = className.toLowerCase().replace(/class|std|standard|grade|th|st|nd|rd/g, '').trim();
  if (/nurs|lkg|ukg|pre|kg|play|junior|senior kg|sr kg|jr kg/.test(className.toLowerCase()) && !/\d/.test(raw)) return 'early';
  const n = /^\d+$/.test(raw) ? Number(raw) : ROMAN[raw.replace(/[^a-z]/g, '')] ?? NaN;
  if (Number.isNaN(n)) return 'upper';
  if (n <= 2) return 'lower';
  if (n <= 5) return 'upper';
  if (n <= 8) return 'middle';
  return 'senior';
}

// ── Bi-monthly cycles ─────────────────────────────────────────────────────────

const PERSONALITY_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Cycle key is `YYYY-N`, N = 1..6 (Jan–Feb = 1 … Nov–Dec = 6). */
export function personalityCycleKeyForDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${Math.floor(d.getMonth() / 2) + 1}`;
}

export function parsePersonalityCycleKey(key: string): { year: number; n: number } | null {
  const m = /^(\d{4})-([1-6])$/.exec(key);
  return m ? { year: Number(m[1]), n: Number(m[2]) } : null;
}

export function personalityCycleLabel(key: string, withYear = false): string {
  const p = parsePersonalityCycleKey(key);
  if (!p) return key;
  const a = PERSONALITY_MONTH_NAMES[(p.n - 1) * 2];
  const b = PERSONALITY_MONTH_NAMES[(p.n - 1) * 2 + 1];
  return `${a}–${b}${withYear ? ` ${p.year}` : ''}`;
}

export function previousPersonalityCycleKey(key: string): string | null {
  const p = parsePersonalityCycleKey(key);
  if (!p) return null;
  return p.n === 1 ? `${p.year - 1}-6` : `${p.year}-${p.n - 1}`;
}

// ── Evaluation / profile DTOs ────────────────────────────────────────────────

export interface PersonalityAnswer {
  questionId: string;
  /** Option ids chosen (one for spectrum/choice, one or more for multi). */
  values: string[];
}

export interface PersonalityEvaluation {
  _id: string;
  studentId: string;
  class: string;
  section: string;
  cycleKey: string;
  answers: PersonalityAnswer[];
  /** Teacher's private observation — never sent to parents. */
  note?: string;
  status: 'draft' | 'submitted';
  evaluatedByName: string;
  submittedAt?: string;
  updatedAt: string;
}

export interface SavePersonalityEvaluationPayload {
  answers: PersonalityAnswer[];
  note?: string;
  submit: boolean;
}

export interface PersonalityRosterEntry {
  studentId: string;
  fullName: string;
  rollNumber?: string;
  photoUrl?: string;
  evaluation: PersonalityEvaluation | null;
}

export interface PersonalityClassBundle {
  cycleKey: string;
  cycleLabel: string;
  band: PersonalityBand;
  roster: PersonalityRosterEntry[];
}

/** One answered question laid out for the report's graphics. */
export interface PersonalityTrait {
  questionId: string;
  domain: PersonalityDomain;
  kind: PersonalityAnswerKind;
  hi: string;
  en: string;
  selected: { id: string; hi: string; en: string }[];
  /** 0..1 spot on the spectrum (spectrum questions only). */
  position?: number;
  lowHi?: string; lowEn?: string; highHi?: string; highEn?: string;
  /** Spots from earlier cycles, oldest first (spectrum only). */
  earlier?: { cycleKey: string; position: number }[];
}

/** A few lines for parents in both languages, read and saved by the class teacher. */
export interface PersonalityParentSummary {
  hi: string;
  en: string;
  /** One thing to try at home. */
  tryHi: string;
  tryEn: string;
  /** The first draft came from AI. */
  fromAi?: boolean;
  checkedByName?: string;
  checkedByNameHi?: string;
  checkedAt?: string;
}

export type SavePersonalityParentSummary = Pick<PersonalityParentSummary, 'hi' | 'en' | 'tryHi' | 'tryEn' | 'fromAi'>;

/** Short names for the spectrum questions a parent sees as dots, most telling first.
 *  Only questions whose high end is a nameable quality are here. */
export const PERSONALITY_TRAIT_NAMES: { id: string; hi: string; en: string }[] = [
  { id: 'L3', hi: 'जिज्ञासा',             en: 'Curious' },
  { id: 'S4', hi: 'मदद करना',            en: 'Helpful' },
  { id: 'E4', hi: 'खुलकर बोलना',         en: 'Speaks up' },
  { id: 'C3', hi: 'दूसरों का ख़याल',      en: 'Caring' },
  { id: 'S1', hi: 'मिलनसार',             en: 'Friendly' },
  { id: 'N3', hi: 'अपने आप काम करना',    en: 'Works on their own' },
  { id: 'L7', hi: 'ज़िम्मेदारी',          en: 'Responsible' },
  { id: 'C2', hi: 'पहल करना',            en: 'Takes the lead' },
  { id: 'L8', hi: 'समय पर काम',          en: 'On time' },
  { id: 'E2', hi: 'हार के बाद सँभलना',    en: 'Bounces back' },
  { id: 'L2', hi: 'ध्यान लगाना',          en: 'Focus' },
  { id: 'N4', hi: 'नई चीज़ों में रुचि',    en: 'Open to new things' },
];

export interface PersonalityProfile {
  childId: string;
  name: string;
  class: string;
  section: string;
  band: PersonalityBand;
  cycleKey: string;
  cycleLabel: string;
  submittedAt?: string;
  traits: PersonalityTrait[];
  attendance: { percent: number | null; presentDays: number; totalDays: number; sinceLabel: string };
  academics: {
    averagePercent: number | null;
    trend: 'up' | 'steady' | 'down' | null;
    subjects: { subject: string; percent: number }[];
  };
  /** Narrative built from the survey + attendance + exam results (no grade). */
  summary: { hi: string; en: string };
  /** "Habits to nurture" gathered from the chosen options. */
  habits: { hi: string; en: string }[];
  /** Missing until the class teacher has checked it. */
  parentSummary?: PersonalityParentSummary;
  evaluatedByName: string;
  evaluatedByNameHi?: string;
  /** Teacher-only; stripped for parents. */
  note?: string;
}

/** What a parent gets: the latest submitted profile (null until the teacher submits one). */
export interface ParentPersonalityBundle {
  childId: string;
  profile: PersonalityProfile | null;
}

// ── Parent feedback on teachers (once per academic year) ─────────────────────

export const TEACHER_FEEDBACK_OPTIONS: { id: string; hi: string; en: string }[] = [
  { id: '5', hi: 'बहुत संतुष्ट', en: 'Very satisfied' },
  { id: '4', hi: 'संतुष्ट', en: 'Satisfied' },
  { id: '3', hi: 'सामान्य', en: 'Neutral' },
  { id: '2', hi: 'कुछ सुधार चाहिए', en: 'Some improvement needed' },
  { id: '1', hi: 'काफ़ी सुधार चाहिए', en: 'Much improvement needed' },
];

export const TEACHER_FEEDBACK_QUESTIONS: { id: string; hi: string; en: string }[] = [
  { id: 'T1', hi: 'शिक्षक का बच्चे के प्रति व्यवहार और स्नेह', en: "Teacher's warmth and behaviour towards my child" },
  { id: 'T2', hi: 'पढ़ाने का तरीका और समझाने की स्पष्टता', en: 'Clarity and way of teaching' },
  { id: 'T3', hi: 'अभिभावकों से संवाद (सूचना, उपलब्धता)', en: 'Communication with parents' },
  { id: 'T4', hi: 'बच्चे पर व्यक्तिगत ध्यान', en: 'Individual attention to my child' },
  { id: 'T5', hi: 'गृहकार्य की मात्रा और उसकी उपयोगिता', en: 'Amount and usefulness of homework' },
  { id: 'T6', hi: 'बच्चा शिक्षक के साथ कितना सहज महसूस करता है', en: 'How comfortable my child feels with the teacher' },
];

export interface TeacherFeedbackStatus {
  academicYear: string;
  submitted: boolean;
  submittedAt?: string;
}

export interface SubmitTeacherFeedbackPayload {
  childId: string;
  answers: { questionId: string; value: string }[];
  appreciation?: string;
  suggestion?: string;
}

export interface TeacherFeedbackSummary {
  academicYear: string;
  responses: number;
  questions: { questionId: string; hi: string; en: string; counts: Record<string, number> }[];
  comments: { className: string; section: string; appreciation?: string; suggestion?: string; submittedAt: string }[];
}
