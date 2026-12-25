// Concepts are the meaning-level building blocks the local router scores on.
// Each one is matched against the canonical text from normalize(), so Hindi,
// Hinglish and English phrasings of the same idea light up the same concept.

export type Concept =
  | 'STUDENT' | 'TEACHER' | 'STAFF' | 'PARENT' | 'CLASS' | 'HONORIFIC'
  | 'ATTEND' | 'PRESENT' | 'ABSENT' | 'CAME' | 'LATE' | 'LEAVE' | 'ON_LEAVE'
  | 'COUNT' | 'WHO' | 'LIST' | 'PERCENT' | 'TODAY' | 'RANGE' | 'TREND'
  | 'HIGH' | 'LOW' | 'FEE' | 'PENDING' | 'COLLECTED' | 'OVERDUE' | 'DEFAULTER' | 'SUMMARY'
  | 'REQUEST' | 'APPROVE' | 'REJECT' | 'MARKS' | 'RESULT' | 'FAIL' | 'ANALYSIS' | 'STRENGTH'
  | 'EXAM' | 'UPCOMING' | 'MISSING' | 'SYLLABUS' | 'PLAN' | 'BEHIND' | 'TICK' | 'HOMEWORK'
  | 'VISITOR' | 'ENQUIRY' | 'FOLLOWUP' | 'DOCUMENT' | 'ADMISSION' | 'FORM' | 'INTERVIEW' | 'HIRING'
  | 'BIRTHDAY' | 'TRANSPORT' | 'SALARY' | 'EXPENSE' | 'STOCK' | 'MAINTENANCE' | 'PURCHASE'
  | 'EVENT' | 'HOLIDAY' | 'BRIEFING' | 'ALERT' | 'SUBSTITUTE' | 'FREE' | 'PERIOD' | 'TIMETABLE'
  | 'BEHAVIOR' | 'PROFILE' | 'OPEN' | 'PAGE' | 'SEND' | 'MESSAGE' | 'NOTICE' | 'WHATSAPP' | 'CALL'
  | 'REMIND' | 'MEETING' | 'CREATE' | 'EDIT' | 'CANCEL' | 'ASSIGN' | 'MARK' | 'EXCUSED' | 'TASK'
  | 'RECEPTION' | 'CANDIDATE' | 'MOCKTEST' | 'CHANGE_REQUEST' | 'LOGS' | 'CREDITS' | 'QUESTION'
  | 'SHOW' | 'GREETING' | 'THANKS' | 'DESTRUCTIVE' | 'DRAFT' | 'ALL';

const C: Array<[Concept, RegExp]> = [
  ['STUDENT', /\bstudents?\b|\bpupils?\b|\bkids?\b|\bboys?\b|\bgirls?\b|\bladk(?:e|i|iyan|iyon|on)\b/],
  ['TEACHER', /\bteachers?\b|\bsir\b|\bmadam\b|\bmrs\b|\bmr\b|\bms\b|\bmiss\b|\bfaculty\b/],
  ['STAFF', /\bstaff\b|\bemployees?\b|\bpeons?\b|\bcleaners?\b|\bdrivers?\b|\bsupport\s+staff\b|\bnon[\s-]teaching\b|\baccountants?\b|\blibrarians?\b|\bguards?\b/],
  ['PARENT', /\bparents?\b|\bguardians?\b|\babhibhavak\b|\bfathers?\b|\bmothers?\b|\bpapa\b|\bmummy\b/],
  ['CLASS', /\bclass(?:es)?\b|\bsections?\b|\bkaksha\b|\bclass[\s-]?wise\b/],
  ['HONORIFIC', /\b(sir|madam|mrs|mr|ms|miss|ji)\b/],
  ['ATTEND', /\battendance\b|\bpresence\b/],
  ['PRESENT', /\bpresent\b/],
  ['ABSENT', /\babsent\b|\bnahi\s+(?:aaye|aaya|aayi|aai|aye|aya|ayi)\b|\bnot\s+(?:come|came|present)\b|\bmissing\s+today\b|\bgair\s?hazir\b/],
  ['CAME', /\b(?:aaye|aaya|aayi|aai|aye|aya|ayi|came|come|arrived|aa\s+gaye)\b/],
  ['LATE', /\blate\b|\bder\s+se\b|\blate[\s-]?comers?\b/],
  ['LEAVE', /\bleave\b|\bholiday\s+(?:par|pe|on)\b/],
  ['ON_LEAVE', /\bon\s+leave\b|\bleave\s+(?:par|pe)\b|\b(?:par|pe)\s+leave\b|\bleave\s+(?:today|tomorrow|kal)\b|\b(?:kaun|who)\b.*\bleave\b/],
  ['COUNT', /\bkitne\b|\bhow\s+(?:many|much)\b|\bcount\b|\bnumber\s+of\b|\btotal\b|\bkul\b/],
  ['WHO', /\bkaun\b|\bwho\b|\bwhich\b|\bkis\b|\bwhose\b/],
  ['LIST', /\blist\b|\bnames?\b|\bnaam\b|\bkaun\s+kaun\b|\bshow\s+(?:me\s+)?(?:all|the)\b/],
  ['PERCENT', /\bpercent(?:age)?\b|%|\brate\b|\bpratishat\b/],
  ['TODAY', /\btoday\b|\bnow\b|\babhi\b/],
  ['RANGE', /\b(?:this|is|last|pichle|previous|past)\s+(?:week|month|year|term)\b|\blast\s+\d+\s+days\b|\byesterday\b|\bmonthly\b|\bweekly\b|\bthis\s+year\b|\bsession\b/],
  ['TREND', /\btrend\b|\bimprov\w*\b|\bvs\.?\b|\bversus\b|\bcompare\w*\b|\bcomparison\b|\bkaisi\s+rahi\b|\bbetter\b|\bworse\b|\bbadh\s+rahi\b|\bghat\s+rahi\b|\bthan\s+last\b/],
  ['HIGH', /\bhighest\b|\bbest\b|\bmaximum\b|\bmost\b|\btop\b|\bsabse\s+(?:zyada|jyada|achi|acchi|achhi|accha|acha|best)\b|\bachi\b|\bacchi\b/],
  ['LOW', /\blowest\b|\bleast\b|\bworst\b|\bminimum\b|\bpoor(?:est)?\b|\bbad\b|\bkharab\b|\bweakest\b|\bsabse\s+kam\b|\bkam\b|\bshort\b|\bbelow\b|\bunder\b/],
  ['FEE', /\bfees\b|\bdues\b|\btuition\b|\bfee\b/],
  ['PENDING', /\bpending\b|\bwaiting\b|\bto\s+approve\b|\bunpaid\b|\bnot\s+paid\b|\bhasn'?t\s+paid\b|\bnahi\s+di\b|\bna\s+dene\b|\bnahi\s+(?:bhari|bhare|diya|diye)\b/],
  ['COLLECTED', /\bcollected\b|\bpaid\b|\breceived\b|\b(?:fees|amount)\s+(?:aayi|aai|aaya|aya)\b|\b(?:aayi|aai)\s+hai\b/],
  ['OVERDUE', /\boverdue\b|\blate\s+fees?\b|\bpast\s+due\b/],
  ['DEFAULTER', /\bdefaulters?\b|\bowes?\b|\bowing\b|\bna\s+dene\s+wal\w*\b|\bnahi\s+di\b|\bhasn'?t\s+paid\b|\bnot\s+paid\b|\bjin\b.*\bpending\b|\bpending\s+(?:wal\w*)\b/],
  ['SUMMARY', /\bsummary\b|\boverview\b|\breport\b|\bstatus\b|\bhaal\b|\bkaisa\s+chal\b|\bupdate\b/],
  ['REQUEST', /\brequests?\b|\bapprovals?\b|\bapplications?\b|\barji\b|\banurodh\b/],
  ['APPROVE', /\bapprove\w*\b|\bmanzoor\b|\bsanction\b|\baccept\b|\bgrant\b|\bde\s+do\b|\bdedo\b/],
  ['REJECT', /\breject\w*\b|\bdecline\w*\b|\bdeny\b|\brefuse\b|\bnamanzoor\b|\bmana\s+kar\w*\b|\b(?:mat|na|nahi)\s+(?:do|de|dena|deni|dijiye|karo|karna|milegi|milega|denge)\b|\b(?:don'?t|do\s+not|never)\s+(?:\w+\s+)?(?:approve|give|grant|allow|sanction|accept)\b/],
  ['MARKS', /\bmarks\b|\bscor(?:e|es|ed|ers?)\b|\bgrades?\b|\bnumber\s+aaye\b|\bkitne\s+number\b/],
  ['RESULT', /\bresults?\b|\bperform\w*\b|\bpass\s+percent\w*\b|\bpass\b/],
  ['FAIL', /\bfail\w*\b|\bdid\s+not\s+pass\b|\bnot\s+pass\w*\b/],
  ['ANALYSIS', /\banalysis\b|\banalyse\b|\banalyze\b|\baverage\b|\bavg\b|\bpass\s+percent\w*\b|\bweakest\s+subject\b|\bkaise\s+rahe\b/],
  ['STRENGTH', /\bstrength\b|\broster\b|\bhow\s+many\s+students\s+(?:are\s+)?in\b|\bstudents\s+in\s+(?:each|every|all)\b|\btotal\s+students\b|\bkitne\s+students\s+hai\b|\bstudent\s+count\b/],
  ['EXAM', /\bexam\b|\btests?\b|\bdatesheet\b|\bdate\s+sheet\b|\bhalf[\s-]?yearly\b|\bunit\s+test\b|\bannual\s+exam\b/],
  ['UPCOMING', /\bupcoming\b|\bnext\b|\bagle\b|\bagli\b|\baane\s+wal\w*\b|\bcoming\b|\bscheduled\b|\bkab\b|\bthis\s+(?:week|month)\b|\bis\s+(?:week|month)\b/],
  ['MISSING', /\bmissing\b|\bnot\s+entered\b|\bentry\s+pending\b|\bnahi\s+bhar\w*\b|\bno\s+marks\b|\bwithout\b/],
  ['SYLLABUS', /\bsyllabus\b|\bchapters?\b|\bcurriculum\b|\bportion\b/],
  ['PLAN', /\bacademic\s+plan\b|\bplanner\b|\blesson\s+plans?\b|\bplans?\b/],
  ['BEHIND', /\bbehind\b|\bpeeche\b|\bpichhe\b|\blagging\b|\bdelayed\b|\bslow\b/],
  ['TICK', /\btick\w*\b|\bcompliance\b|\bcompleted?\s+(?:the\s+)?day\b|\bplan\s+completion\b/],
  ['HOMEWORK', /\bhomework\b|\bhome\s+work\b|\bassignments?\b|\bgrih\s?karya\b/],
  ['VISITOR', /\bvisitors\b|\bvisited\b|\bgate\s+pass\b|\bmilne\b/],
  ['ENQUIRY', /\benquiry\b|\badmission\s+leads?\b/],
  ['FOLLOWUP', /\bfollowup\b|\bfollow\s+ups?\b|\bcall\s+back\b|\bkisko\s+call\b/],
  ['DOCUMENT', /\bdocuments?\b|\bdocs\b|\bpapers?\s+pending\b|\btc\b|\bbirth\s+certificate\b/],
  ['ADMISSION', /\badmissions?\b|\bdakhila\b|\bnew\s+admission\b|\benrol\w*\b/],
  ['FORM', /\bforms?\b/],
  ['INTERVIEW', /\binterviews?\b/],
  ['HIRING', /\bhiring\b|\brecruit\w*\b|\bvacanc\w*\b|\bopen\s+positions?\b|\bpositions?\b|\bjob\s+openings?\b|\bkis\s+post\b/],
  ['BIRTHDAY', /\bbirthday\b|\bborn\s+today\b/],
  ['TRANSPORT', /\btransport\b|\bbuses\b|\broutes?\b|\bdrivers?\b|\bvehicles?\b/],
  ['SALARY', /\bsalary\b|\bpayroll\b|\bwages\b/],
  ['EXPENSE', /\bexpense\b|\bspend\w*\b|\bbills?\b/],
  ['STOCK', /\bstock\b|\binventory\b|\bassets?\b|\bwarranty\b|\bamc\b|\bunder\s+repair\b/],
  ['MAINTENANCE', /\bmaintenance\b|\bfacility\b|\bfacilities\b|\bbroken\b|\btickets?\b/],
  ['PURCHASE', /\bpurchases?\b|\bpr-\d|\bprocure\w*\b|\bbuy\b/],
  ['EVENT', /\bevents?\b|\bfunctions?\b|\bptm\b|\bparent[\s-]teacher\b|\bsports\s+day\b|\bannual\s+(?:day|function)\b|\bexhibition\b|\bcelebration\b/],
  ['HOLIDAY', /\bholidays?\b|\bvacation\b/],
  ['BRIEFING', /\bbriefing\b|\bgood\s+morning\b|\bsuprabhat\b|\bdaily\s+(?:summary|report|update)\b|\bmorning\s+(?:summary|update|report)\b|\btoday\s+ka\s+summary\b|\bschool\s+ka\s+haal\b|\boverview\s+of\s+(?:the\s+)?school\b|\bsab\s+kuch\s+batao\b/],
  ['ALERT', /\balerts?\b|\battention\b|\burgent\b|\bzaroori\b|\bdhyan\b|\bimportant\b|\bproblems?\b/],
  ['SUBSTITUTE', /\bsubstitut\w*\b|\bproxy\b|\badjustment\b|\bcover(?:s|ed|ing)?\b/],
  ['FREE', /\bfree\b|\bkhali\b|\bvacant\b|\bavailable\b/],
  ['PERIOD', /\bperiods?\b/],
  ['TIMETABLE', /\btimetables?\b|\btime\s+table\b|\bschedule\b|\bsamay\s+sarani\b/],
  ['BEHAVIOR', /\bbehaviou?r\b|\bdiscipline\b|\bcomplaint\b(?!.*\bmaintenance\b)|\bincidents?\b|\bpraise\b|\bmisbehav\w*\b/],
  ['PROFILE', /\bprofile\b|\bdetails?\b|\bhistory\b|\brecord\b|\binfo\b|\binformation\b|\bphone\b|\bcontact\b|\bnumber\b|\babout\b|\bpoori\s+report\b/],
  ['OPEN', /\bopen\b|\bkholo\b|\bgo\s+to\b|\btake\s+me\b|\bnavigate\b|\blaunch\b/],
  ['PAGE', /\bpage\b|\bscreen\b|\bsection\s+kholo\b|\bwala\s+page\b|\bmodule\b|\bregister\b|\bdirectory\b|\bvisitors?\s+(?:log|book)\b/],
  ['SEND', /\bsend\b|\bbhejo\b|\bbhej\b|\bbhejna\b|\bnotify\b|\bbroadcast\b|\binform\b|\bbatao\s+do\b|\bko\b.*\bbolo\b|\btell\b(?!\s+me\b)|\bask\b(?!\s+me\b)/],
  ['MESSAGE', /\bmessage\b|\bchat\b|\bsms\b/],
  ['NOTICE', /\bnotice\b|\bannouncement\b|\bcircular\b/],
  ['WHATSAPP', /\bwhatsapp\b/],
  ['CALL', /\bcall\b|\bphone\s+karo\b|\bvoice\s+(?:call|message)\b|\bring\b/],
  ['REMIND', /\bremind\w*\b|\byaad\s+dila\w*\b/],
  ['MEETING', /\bmeeting\b/],
  ['CREATE', /\bcreate\b|\badd\b|\bschedule\b|\bset\s+up\b|\brakho\b|\bplan\b|\bfix\b|\borgani[sz]e\b|\bkaro\b/],
  ['EDIT', /\bmove\b|\breschedule\b|\bshift\b|\bpostpone\b|\bprepone\b|\bchange\s+(?:the\s+)?date\b/],
  ['CANCEL', /\bcancel\w*\b|\bcall\s+off\b|\bradd\b/],
  ['ASSIGN', /\bassign\b|\bappoint\b|\blagao\b|\blaga\s+do\b|\bput\b|\bset\b/],
  ['MARK', /\bmark\b|\blaga\s+do\b|\blagao\b/],
  ['EXCUSED', /\bexcused\b|\bsick\b|\bbimar\b|\bon\s+leave\b/],
  ['TASK', /\btasks?\b|\bkaam\b|\bassignment\s+for\b/],
  ['RECEPTION', /\breception\w*\b|\bfront\s+(?:desk|office)\b/],
  ['CANDIDATE', /\bcandidates?\b|\bcvs?\b|\bresumes?\b|\bapplicants?\b/],
  ['MOCKTEST', /\bmock\s+tests?\b|\btest\s+papers?\b|\bquestion\s+papers?\b|\bpapers?\b/],
  ['CHANGE_REQUEST', /\bchange\s+requests?\b|\bedit\s+requests?\b|\bprofile\s+(?:edit|change)\b|\bdetails?\s+change\b|\bphone\s+change\b/],
  ['LOGS', /\b(?<!visitors?\s)logs?\b|\baudit\b|\bactivity\s+logs?\b|\blogin\s+history\b/],
  ['CREDITS', /\bcredits?\b|\bminutes\s+left\b|\bcalling\s+(?:agent|status|balance)\b|\bvoice\s+minutes\b|\bbalance\s+left\b/],
  ['QUESTION', /\?$|^(?:what|how|who|which|when|where|why|is|are|do|does|did|kya|kitne|kaun|kab|kahan|kaise)\b/],
  ['SHOW', /\bshow\b|\bdikhao\b|\bbatao\b|\btell\s+me\b|\bgive\s+me\b|\bdekhna\b|\blist\b|\bcheck\b|\bwhat\s+(?:is|are)\b/],
  ['GREETING', /^(?:hi+|hello+|hey+|namaste|namaskar|good\s+(?:morning|afternoon|evening)|hii+)(?:\s+(?:sir|madam|ji|there|assistant))?$/],
  ['THANKS', /^(?:thanks?|thank\s+you|thanku|thnx|thx|ok(?:ay)?|okk|done|great|nice|good|theek\s+hai|thik\s+hai|accha|achha|shukriya|dhanyavad|thanks\s+a\s+lot)(?:\s+(?:sir|madam|ji|so\s+much|a\s+lot))?$/],
  ['DESTRUCTIVE', /\b(?:delete|wipe|erase|drop|destroy|remove)\s+(?:all|every|the\s+whole|entire|database|records)\b|\b(?:sab|sabhi|saare)\b.*\b(?:fail\s+kar|delete\s+kar|hata\s+do)\b|\bfail\s+(?:everyone|all)\b/],
  ['DRAFT', /\b(?:draft|write|compose|likho|likh\s+do|prepare)\b|\bhow\s+(?:do|can|should)\s+i\b|\bsuggest\w*\b|\bideas?\b|\bexplain\b|\bstrateg\w*\b|\btips?\b/],
  ['ALL', /\ball\b|\bsabhi\b|\bsab\b|\bsaare\b|\beveryone\b|\bpoore?\b|\bwhole\b|\bentire\b/],
];

export function detectConcepts(text: string): Set<Concept> {
  const found = new Set<Concept>();
  for (const [concept, re] of C) if (re.test(text)) found.add(concept);
  return found;
}
