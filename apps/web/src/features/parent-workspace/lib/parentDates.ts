// Dates and times as parents read them. Hindi month and day names are written out
// because browsers disagree on the short forms.

export type ParentLang = 'hi' | 'en';

const HI_MONTHS = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const HI_MONTHS_SHORT = ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सितं', 'अक्टू', 'नवं', 'दिसं'];
const HI_DAYS = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const HI_DAYS_SHORT = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];

/** YYYY-MM-DD as a UTC day, so it never shifts with the phone's time zone. */
const utcDay = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/** Today in India, YYYY-MM-DD. */
export const todayIso = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const en = (iso: string, options: Intl.DateTimeFormatOptions) =>
  utcDay(iso).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' }).replace(',', '');

/** "24 दिसंबर" / "24 December" */
export function dayMonth(iso: string, lang: ParentLang): string {
  const d = utcDay(iso);
  return lang === 'hi' ? `${d.getUTCDate()} ${HI_MONTHS[d.getUTCMonth()]}` : en(iso, { day: 'numeric', month: 'long' });
}

/** "24 दिसं" / "24 Dec" */
export function dayMonthShort(iso: string, lang: ParentLang): string {
  const d = utcDay(iso);
  return lang === 'hi' ? `${d.getUTCDate()} ${HI_MONTHS_SHORT[d.getUTCMonth()]}` : en(iso, { day: 'numeric', month: 'short' });
}

/** "गुरु, 17 दिसं" / "Thu, 17 Dec" */
export function weekdayShortDate(iso: string, lang: ParentLang): string {
  const weekday = lang === 'hi' ? HI_DAYS_SHORT[utcDay(iso).getUTCDay()] : en(iso, { weekday: 'short' });
  return `${weekday}, ${dayMonthShort(iso, lang)}`;
}

/** "शनिवार 19 दिसंबर" / "Saturday 19 December" */
export function weekdayDate(iso: string, lang: ParentLang): string {
  const weekday = lang === 'hi' ? HI_DAYS[utcDay(iso).getUTCDay()] : en(iso, { weekday: 'long' });
  return `${weekday} ${dayMonth(iso, lang)}`;
}

/** "YYYY-MM" → "दिसंबर" / "December", with the year when it is not this one. */
export function monthName(month: string, lang: ParentLang, today = todayIso()): string {
  const name = lang === 'hi' ? HI_MONTHS[Number(month.slice(5, 7)) - 1] : en(`${month}-01`, { month: 'long' });
  return month.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${month.slice(0, 4)}`;
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** "09:00" → "सुबह 9:00" / "9:00 am". Anything else is shown as it was typed. */
export function clock(time: string, lang: ParentLang): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return time;
  const h = Number(match[1]);
  const shown = `${h % 12 || 12}:${match[2]}`;
  if (lang === 'en') return `${shown} ${h < 12 ? 'am' : 'pm'}`;
  const part = h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात';
  return `${part} ${shown}`;
}

/** Until when homework is due: "कल तक", "शनिवार 19 तक" / "by tomorrow", "by Saturday 19". */
export function dueBy(iso: string, lang: ParentLang, today = todayIso()): string {
  const days = Math.round((utcDay(iso).getTime() - utcDay(today).getTime()) / 86_400_000);
  const hi = lang === 'hi';
  if (days === 0) return hi ? 'आज तक' : 'by today';
  if (days === 1) return hi ? 'कल तक' : 'by tomorrow';
  if (days < 0) return hi ? `${dayMonth(iso, lang)} तक था` : `was due ${dayMonthShort(iso, lang)}`;
  if (days < 7) {
    const d = utcDay(iso);
    return hi ? `${HI_DAYS[d.getUTCDay()]} ${d.getUTCDate()} तक` : `by ${en(iso, { weekday: 'long' })} ${d.getUTCDate()}`;
  }
  return hi ? `${dayMonth(iso, lang)} तक` : `by ${dayMonth(iso, lang)}`;
}
