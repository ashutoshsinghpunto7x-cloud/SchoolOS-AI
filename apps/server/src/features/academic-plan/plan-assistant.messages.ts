// ── Why a planner change can't be made, in words a teacher would use ─────────
// These come from our own checks, not from the model, so they need both languages here.
// Hinglish gets the English text, as everywhere else in the assistant.

export type PlanLang = 'en' | 'hi';

const DAYS = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
};
const MONTHS = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

/** '2027-01-05' → "Tue 5 January" / "मंगल 5 जनवरी" */
export function sayDate(key: string, lang: PlanLang): string {
  const d = new Date(`${key}T00:00:00Z`);
  // The pattern allows a date that does not exist, such as 2027-02-31.
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== key) return key;
  return `${DAYS[lang][d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

/** '2027-01' → "January 2027" / "जनवरी 2027" */
export function sayMonth(key: string, lang: PlanLang): string {
  const name = MONTHS[lang][Number(key.slice(5)) - 1];
  return name ? `${name} ${key.slice(0, 4)}` : key;
}

export function planMessages(lang: PlanLang) {
  const hi = lang === 'hi';
  const on = (key: string) => sayDate(key, lang);
  return {
    noPeriod: (date: string) => (hi
      ? `इस प्लान में ${on(date)} को कोई पीरियड नहीं है।`
      : `There is no period on ${on(date)} in this plan.`),
    examDay: (date: string) => (hi
      ? `${on(date)} परीक्षा का दिन है, इसलिए इसे यहाँ से नहीं बदला जा सकता।`
      : `${on(date)} is an exam day, so it can't be changed here.`),
    noChapter: (name: string) => (hi
      ? `इस विषय में "${name}" नाम का कोई पाठ नहीं मिला।`
      : `I couldn't find a chapter called "${name}" for this subject.`),
    bothFree: (a: string, b: string) => (hi
      ? `${on(a)} और ${on(b)} दोनों को पीरियड खाली है, इसलिए बदलने के लिए कुछ नहीं है।`
      : `${on(a)} and ${on(b)} are both free periods, so there is nothing to swap.`),
    nothingToMark: (date: string) => (hi
      ? `${on(date)} को पीरियड खाली है, इसलिए दर्ज करने के लिए कोई पाठ नहीं है।`
      : `${on(date)} is a free period, so there is no lesson to mark.`),
    nothingToShift: (date: string) => (hi
      ? `${on(date)} को पीरियड खाली है, इसलिए आगे बढ़ाने के लिए कोई पाठ नहीं है।`
      : `${on(date)} is a free period, so there is no lesson to move forward.`),
    fixedLesson: (date: string) => (hi
      ? `${on(date)} का पाठ आगे नहीं बढ़ाया जा सकता। वह पूरा हो चुका है या परीक्षा से जुड़ा है।`
      : `The lesson on ${on(date)} can't be moved forward. It is already finished or tied to an exam.`),
    /** Shifting needs one free period later on for every period moved. */
    noRoom: (date: string, free: number, by: number) => {
      if (free === 0) {
        return hi
          ? `${on(date)} के बाद कोई पीरियड खाली नहीं है, इसलिए पाठ आगे नहीं बढ़ाए जा सकते। चाहें तो इस पाठ को किसी और तारीख़ के पाठ से बदल सकते हैं।`
          : `There is no free period after ${on(date)}, so the lessons can't be moved forward. You can swap this lesson with one on another date instead.`;
      }
      return hi
        ? `${on(date)} के बाद सिर्फ़ ${free} पीरियड खाली ${free === 1 ? 'है' : 'हैं'}, इसलिए पाठ ${by} पीरियड आगे नहीं बढ़ाए जा सकते। ${free} पीरियड आगे बढ़ाना हो तो बताइए।`
        : `There ${free === 1 ? 'is only 1 free period' : `are only ${free} free periods`} after ${on(date)}, so the lessons can't be moved forward by ${by}. I can move them by ${free} if you like.`;
    },
    notThatMonth: (name: string, month: string) => (hi
      ? `${sayMonth(month, lang)} में "${name}" पढ़ाना तय नहीं है।`
      : `"${name}" is not scheduled in ${sayMonth(month, lang)}.`),
  };
}
