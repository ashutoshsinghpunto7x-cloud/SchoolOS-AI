// Words that are never part of a person's name. Anything outside this list that
// looks like a name ("Riya Sharma", "Gupta madam") is a name candidate, which the
// name index then confirms against the school's own student / teacher records.

const WORDS = ` itne itna itni doing studying padh rahi raha saal varsh year years yearly session academic 
a an the this that these those it its is are was were be been am do does did done doing have has had having
i me my mine we us our you your he him his she her they them their who whom whose which what when where why how
of in on at to for from by with about regarding into onto over under between among through during before after above below
and or but not no yes if then than so too very just only also even still already again ever never always
all any some each every both either neither none many much more most less least few several own same other another
can could will would shall should may might must please plz pls kindly ok okay okk hi hello hey thanks thank
get give gave given show shown tell told say said see seen check find found list lists open close go take make made
let know want wanna need needs like look send sent mark marked put set add create created update change changed move
moved assign assigned approve approved reject rejected cancel cancelled schedule scheduled call called remind reminder
reminders notify broadcast post posted share select hold review reschedule fix arrange plan planned clear remove delete wipe
today tomorrow yesterday kal parso now abhi currently current recent recently latest last next upcoming previous
day days week weeks month months year years morning afternoon evening night date dates time times daily weekly monthly
monday tuesday wednesday thursday friday saturday sunday somvar mangalvar budhvar guruvar veervar shukravar shukrawar shanivar ravivar
january february march april may june july august september october november december
jan feb mar apr jun jul aug sep sept oct nov dec tarikh baje bje am pm
students student teachers teacher staff sir madam mrs mr ms miss ji principal parents parent father mother papa mummy
guardian kids class classes section sections grade standard std kaksha school schools office reception receptionist accountant
attendance present absent late leave holiday holidays came come coming arrived arrive register registers
fees pending collected collection paid payment payments receipt amount total balance overdue defaulters defaulter dues expense
salary payroll budget money rupees rs inr lakh lakhs crore thousand
marks result results exam test tests mock paper papers subject subjects topper toppers rank ranks pass fail failed
maths science english hindi sst social studies computer sanskrit physics chemistry biology evs gk history geography
percent percentage average avg highest lowest best worst weakest weak strong top bottom most least count number numbers
timetable period periods free substitute substitutes substitution proxy cover lesson lessons syllabus chapter chapters
academic plans planner progress behind compliance ticked tick homework assignment posts news activities
enquiry admission admissions followup documents document forms form status pipeline stage funnel converted lost
visitors visitor gate pass interview interviews candidate candidates hiring position positions post vacancy recruitment
birthday transport buses bus route routes driver drivers vehicle vehicles stock inventory assets asset warranty amc
maintenance complaint ticket tickets purchase purchases request requests approval approvals pending event events function ptm
briefing summary overview report reports card cards alerts alert urgent important attention problem problems issue issues
profile details detail info information record records history phone contact address mobile logs log audit activity
message notice whatsapp voice meeting task tasks chat group groups login password settings dashboard home page screen
analytics insights calendar directory employees employee
kitne total kaun kis kya kyu kyon kyun kab kaha kahan kaise kaisa kaisi kitna
hai h he hain hn ho tha thi the thy hua hui hue hoga hogi honge
ki ka ke ko se me mein mai par pe tak bhi to aur ya ne wala wale wali walo walon liye lie sath saath baad pehle
batao dikhao dikha bolo bol kholo khol dekhna dekh karo kar kare kariye karna karni karne krdo kardo do de dena dedo
bhejo bhej bhejna lagao laga lagado rakho rakh daal dal daalo hatao mat dijiye diya diye di
aaye aaya aayi aai aye aya ayi nahi nhi na sab sabhi saare sari saari koi kuch kuchh sabse zyada jyada covers covered covering bahut bohot bohut kaafi kafi kam acha achi accha achhe acche
apna apne apni mera meri mere mujhe mujhse hum hamare aap aapka unka unki unke iska iski uska uski inka
naam names list baaki pending jama kharcha shikayat jaldi urgent zaroori dhyan haal
lkg ukg nursery prep kg
half yearly annual final term mid unit board boards pre quarterly periodic mock
follow ups up bhare bhara bhari bharna gaye gaya gayi gai raha rahi rahe chal chalu chalti hota hoti hote lena leke le
aana aane jana jaana karna karni deni dena dene diya dijiye milna mil mile wapas abhi tak kitna khatam complete completed
sheet file files office room cabin duty duties chahiye chahie hoga hogi sakte sakta sakti baare baat jaankari jankari
register directory section module
drop dropped dropping fell falling decline declined improve improved improving improvement change changed lagging struggling gire gira giri
kamzor kamjor pichhe piche peeche aage
har kisi kise kisko jis jinka jinki sabko sabka logo log logon wahan yahan idhar udhar aisa aise waisa phir fir bas sirf zara thoda jara
among between everyone everybody someone anyone people person chalega bata dijiye karwa karwao karao padhai padha
`;

export const VOCAB: ReadonlySet<string> = new Set(WORDS.split(/\s+/).filter(Boolean));

/** Titles that sit next to a teacher / staff name. */
export const HONORIFICS = new Set(['sir', 'madam', 'mrs', 'mr', 'ms', 'miss', 'ji', 'maam', 'mam', 'dr', 'teacher', 'master']);
