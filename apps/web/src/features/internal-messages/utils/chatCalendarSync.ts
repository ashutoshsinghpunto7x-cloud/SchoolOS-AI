export interface DetectedCalendarEvent {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;
  startTime?: string; // HH:MM
  endTime?: string;
  label: string;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2,
  wednesday: 3, wed: 3, thursday: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseTime(text: string): { startTime: string; endTime: string; label: string } | null {
  const m = text.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i)
    ?? text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  let hour = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const meridiem = m[3]?.toLowerCase();
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (hour > 23 || min > 59) return null;
  const startTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  const endHour = Math.min(23, hour + 1);
  const endTime = `${String(endHour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  const displayHour = hour % 12 || 12;
  const displayAmPm = hour >= 12 ? 'PM' : 'AM';
  const label = `${displayHour}:${String(min).padStart(2, '0')} ${displayAmPm}`;
  return { startTime, endTime, label };
}

/**
 * Recognizes date/time mentions in a chat message (e.g. "tomorrow at 10am",
 * "Monday 2:30pm", "15 Dec", "2026-12-10") so staff can sync it to the School Calendar.
 */
export function extractCalendarEventFromText(body: string, referenceIso?: string): DetectedCalendarEvent | null {
  const text = body.trim();
  if (!text || text.length < 4) return null;

  const base = referenceIso ? new Date(referenceIso) : new Date();
  let target: Date | null = null;
  let dateLabel = '';

  const isoMatch = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  const dmyMatch = text.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i);
  const mdyMatch = text.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b/i);
  const slashMatch = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/);
  const weekdayMatch = text.match(/\b(?:this|next|on)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);

  if (/\b(tomorrow|tmrw|kal)\b/i.test(text)) {
    target = new Date(base);
    target.setDate(target.getDate() + 1);
    dateLabel = 'Tomorrow';
  } else if (/\b(today|aaj)\b/i.test(text) && parseTime(text)) {
    target = new Date(base);
    dateLabel = 'Today';
  } else if (isoMatch) {
    target = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    dateLabel = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } else if (dmyMatch) {
    const mon = MONTHS[dmyMatch[2].toLowerCase()];
    target = new Date(base.getFullYear(), mon, Number(dmyMatch[1]));
    dateLabel = `${dmyMatch[1]} ${dmyMatch[2].slice(0, 3)}`;
  } else if (mdyMatch) {
    const mon = MONTHS[mdyMatch[1].toLowerCase()];
    target = new Date(base.getFullYear(), mon, Number(mdyMatch[2]));
    dateLabel = `${mdyMatch[2]} ${mdyMatch[1].slice(0, 3)}`;
  } else if (slashMatch) {
    const year = slashMatch[3] ? Number(slashMatch[3]) : base.getFullYear();
    target = new Date(year, Number(slashMatch[2]) - 1, Number(slashMatch[1]));
    dateLabel = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } else if (weekdayMatch) {
    const want = WEEKDAYS[weekdayMatch[1].toLowerCase()];
    const cur = base.getDay();
    const diff = (want - cur + 7) % 7 || 7;
    target = new Date(base);
    target.setDate(target.getDate() + diff);
    dateLabel = weekdayMatch[1].charAt(0).toUpperCase() + weekdayMatch[1].slice(1).toLowerCase();
  }

  if (!target || Number.isNaN(target.getTime())) return null;

  const time = parseTime(text);
  const ymd = toYMD(target);
  const cleanTitle = text.replace(/\s+/g, ' ').slice(0, 72);

  return {
    title: cleanTitle,
    startDate: ymd,
    endDate: ymd,
    startTime: time?.startTime,
    endTime: time?.endTime,
    label: time ? `${dateLabel}, ${time.label}` : dateLabel,
  };
}
