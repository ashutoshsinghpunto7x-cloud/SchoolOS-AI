// ── Zero-token replies ────────────────────────────────────────────────────────
// Every data question is answered from the fetched data by code: a bespoke
// sentence for the common questions (English and Hindi), and a careful generic
// rendering for everything else. The model writes a reply only when the
// Principal asks for analysis — "why", "explain", "compare", "suggest" — see
// needsModelWriteUp().

import { LABELS_HI, VALUES_HI } from './reply-labels-hi';

type D = Record<string, unknown>;
/** `all`: the whole list was asked for, so it is not cut short. */
type Lang = { hi: boolean; all?: boolean };

const rupees = (n: unknown) => (typeof n === 'number' ? `₹${Math.round(n).toLocaleString('en-IN')}` : '—');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = <T = D>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const cls = (c: unknown, s: unknown) => (str(c) ? `${c}${str(s) ? `-${s}` : ''}` : '');
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pick = (l: Lang, en: string, hi: string) => (l.hi ? hi : en);

const MAX_LINES = 15;
const MAX_LINES_FULL = 60;
const WANTS_FULL_LIST = /\b(?:full|complete|entire)\s+list\b|\ball\s+(?:the\s+)?names\b/i;
const WANTS_NAMES = /\b(?:names?|naam|lists?|roster|who|kaun)\b|नाम|सूची|लिस्ट|कौन/i;

/** "- " list with a "…and N more" tail, so a long list stays readable when spoken aloud too. */
function bullets(lines: string[], l: Lang, total?: number): string {
  const shown = lines.slice(0, l.all ? MAX_LINES_FULL : MAX_LINES);
  const more = (total ?? lines.length) - shown.length;
  const tail = more > 0 ? [pick(l, `…and ${more} more.`, `…और ${more} और।`)] : [];
  return [...shown.map((x) => `- ${x}`), ...tail].join('\n');
}

function listReply(headline: string, lines: string[], l: Lang, total?: number): string {
  return lines.length ? `${headline}\n${bullets(lines, l, total)}` : headline;
}

const withNote = (text: string, d: D) => (str(d.note) ? `${text}\n${d.note}` : text);

/** Before the first class is marked, "0 absent" would sound like good news. */
const NOT_MARKED = (l: Lang) => pick(l, 'No class has attendance marked yet today.', 'आज अभी किसी कक्षा की उपस्थिति दर्ज नहीं हुई है।');
const sharedClasses = (c: D): string[] | null => (Array.isArray(c.shared) && c.shared.length > 1 ? (c.shared as D[]).map((x) => cls(x.class, x.section)) : null);

// ── Bespoke templates ────────────────────────────────────────────────────────
const T: Record<string, (d: D, l: Lang, q: string) => string | null> = {
  ATTENDANCE_SUMMARY: (d, l) => {
    if (num(d.studentsPresent) === null && num(d.teachersPresent) === null) return null;
    const lines: string[] = [];
    if (num(d.studentsPresent) !== null) {
      lines.push(pick(l, `Students: ${d.studentsPresent} of ${d.studentsTotal} present (${d.attendanceRate}%), ${d.studentsAbsent} absent${num(d.studentsOnLeave) ? `, ${d.studentsOnLeave} on leave` : ''}.`,
        `छात्र: ${d.studentsTotal} में से ${d.studentsPresent} उपस्थित (${d.attendanceRate}%), ${d.studentsAbsent} अनुपस्थित${num(d.studentsOnLeave) ? `, ${d.studentsOnLeave} छुट्टी पर` : ''}।`));
    }
    if (num(d.teachersPresent) !== null) {
      lines.push(pick(l, `Teachers: ${d.teachersPresent} of ${d.teachersTotal} present, ${d.teachersAbsent} absent.`, `शिक्षक: ${d.teachersTotal} में से ${d.teachersPresent} उपस्थित, ${d.teachersAbsent} अनुपस्थित।`));
    }
    const hi = d.highestAttendanceClass as D | null;
    const lo = d.lowestAttendanceClass as D | null;
    if (hi && lo) {
      lines.push(pick(l, `Best: Class ${cls(hi.class, hi.section)} at ${hi.percentage}%. Lowest: Class ${cls(lo.class, lo.section)} at ${lo.percentage}%.`,
        `सबसे अच्छी: कक्षा ${cls(hi.class, hi.section)} (${hi.percentage}%)। सबसे कम: कक्षा ${cls(lo.class, lo.section)} (${lo.percentage}%)।`));
    }
    return lines.join('\n');
  },
  STUDENT_PRESENT_COUNT: (d, l) => num(d.studentsPresent) === null ? null : d.studentsTotal === 0 ? NOT_MARKED(l)
    : pick(l, `${d.studentsPresent} of ${d.studentsTotal} students are present today.`, `आज ${d.studentsTotal} में से ${d.studentsPresent} छात्र उपस्थित हैं।`),
  STUDENT_ABSENT_COUNT: (d, l) => num(d.studentsAbsent) === null ? null : d.studentsTotal === 0 ? NOT_MARKED(l)
    : pick(l, `${plural(d.studentsAbsent as number, 'student is', 'students are')} absent today${num(d.studentsOnLeave) ? ` (${d.studentsOnLeave} more on approved leave)` : ''}.`,
      `आज ${d.studentsAbsent} छात्र अनुपस्थित हैं${num(d.studentsOnLeave) ? ` (${d.studentsOnLeave} स्वीकृत छुट्टी पर)` : ''}।`),
  ATTENDANCE_PERCENTAGE: (d, l) => num(d.attendanceRate) === null ? null : d.studentsTotal === 0 ? NOT_MARKED(l)
    : pick(l, `Today's student attendance is ${d.attendanceRate}% (${d.studentsPresent} of ${d.studentsTotal} present).`,
      `आज की छात्र उपस्थिति ${d.attendanceRate}% है (${d.studentsTotal} में से ${d.studentsPresent} उपस्थित)।`),
  TEACHER_ATTENDANCE: (d, l) => num(d.teachersPresent) === null ? null
    : pick(l, `${d.teachersPresent} of ${d.teachersTotal} teachers are present today (${d.teachersAbsent} absent).`,
      `आज ${d.teachersTotal} में से ${d.teachersPresent} शिक्षक उपस्थित हैं (${d.teachersAbsent} अनुपस्थित)।`),
  TEACHER_ABSENT_COUNT: (d, l) => num(d.teachersAbsent) === null ? null
    : pick(l, `${plural(d.teachersAbsent as number, 'teacher is', 'teachers are')} absent today.`, `आज ${d.teachersAbsent} शिक्षक अनुपस्थित हैं।`),
  HIGHEST_ATTENDANCE_CLASS: (d, l) => {
    const c = d.highestAttendanceClass as D | null;
    if (!c) return NOT_MARKED(l);
    const same = sharedClasses(c);
    if (same) return pick(l, `Classes ${same.join(', ')} share the highest attendance today: ${c.percentage}%.`, `आज सबसे अधिक उपस्थिति कक्षा ${same.join(', ')} की है: ${c.percentage}%।`);
    return pick(l, `Class ${cls(c.class, c.section)} has the highest attendance today: ${c.percentage}%.`, `आज सबसे अधिक उपस्थिति कक्षा ${cls(c.class, c.section)} की है: ${c.percentage}%।`);
  },
  LOWEST_ATTENDANCE_CLASS: (d, l) => {
    const c = d.lowestAttendanceClass as D | null;
    if (!c) return NOT_MARKED(l);
    const same = sharedClasses(c);
    if (same) return pick(l, `Classes ${same.join(', ')} share the lowest attendance today: ${c.percentage}%.`, `आज सबसे कम उपस्थिति कक्षा ${same.join(', ')} की है: ${c.percentage}%।`);
    return pick(l, `Class ${cls(c.class, c.section)} has the lowest attendance today: ${c.percentage}%.`, `आज सबसे कम उपस्थिति कक्षा ${cls(c.class, c.section)} की है: ${c.percentage}%।`);
  },
  ABSENT_TEACHERS_LIST: (d, l) => {
    const list = arr<D>(d.absentTeachers);
    const n = num(d.absentCount) ?? list.length;
    if (!n) return pick(l, 'All teachers have checked in today — nobody is absent.', 'आज सभी शिक्षक उपस्थित हैं — कोई अनुपस्थित नहीं है।');
    const lines = list.map((t) => `${t.name}${arr(t.subjects).length ? ` (${arr(t.subjects).join(', ')})` : ''}${t.onApprovedLeave ? pick(l, ' — on approved leave', ' — स्वीकृत छुट्टी') : ''}`);
    return listReply(pick(l, `${plural(n, 'teacher is', 'teachers are')} absent today:`, `आज ${n} शिक्षक अनुपस्थित हैं:`), lines, l, n);
  },
  ABSENT_STUDENTS_LIST: (d, l) => {
    const list = arr<D>(d.absentStudents);
    const n = num(d.absentCount) ?? list.length;
    const where = str(d.classFilter) ? pick(l, ` in Class ${d.classFilter}`, ` कक्षा ${d.classFilter} में`) : '';
    if (!n && d.marked === false) return where ? pick(l, `No attendance is marked${where} today.`, `आज${where} कोई उपस्थिति दर्ज नहीं हुई है।`) : NOT_MARKED(l);
    if (!n) return withNote(pick(l, `No students are marked absent${where} today.`, `आज${where} कोई छात्र अनुपस्थित दर्ज नहीं है।`), d);
    const lines = list.map((s) => `${s.name} (${cls(s.class, s.section)})`);
    return withNote(listReply(pick(l, `${plural(n, 'student is', 'students are')} absent${where} today:`, `आज${where} ${n} छात्र अनुपस्थित हैं:`), lines, l, n), d);
  },
  CLASS_ATTENDANCE_PERIOD: (d, l) => {
    const p = d.period as D | undefined;
    if (num(d.totalEntries) === 0) return pick(l, `No attendance was marked for ${d.filter ?? 'the school'} in ${p?.label ?? 'that period'}.`, `${p?.label ?? 'उस अवधि'} में ${d.filter ?? 'स्कूल'} की कोई उपस्थिति दर्ज नहीं है।`);
    const head = pick(l,
      `${d.filter === 'whole school' ? 'Whole school' : `Class ${d.filter}`}, ${p?.label ?? ''} (${p?.from} to ${p?.to}): ${d.attendancePercent}% attendance over ${d.schoolDaysWithAttendance} school days — ${d.presentEntries} present and ${d.absentEntries} absent student-days.`,
      `${d.filter === 'whole school' ? 'पूरा स्कूल' : `कक्षा ${d.filter}`}, ${p?.label ?? ''} (${p?.from} से ${p?.to}): ${d.schoolDaysWithAttendance} स्कूल दिनों में ${d.attendancePercent}% उपस्थिति — ${d.presentEntries} उपस्थित और ${d.absentEntries} अनुपस्थित छात्र-दिवस।`);
    const rows = arr<D>(d.byClass);
    if (rows.length <= 1) return head;
    return listReply(head, rows.map((r) => `${r.class}: ${r.attendancePercent}%`), l);
  },
  LOW_ATTENDANCE_STUDENTS: (d, l) => {
    const list = arr<D>(d.students);
    const n = num(d.studentsBelowThreshold) ?? list.length;
    const where = str(d.classFilter) ? pick(l, ` in Class ${d.classFilter}`, ` कक्षा ${d.classFilter} में`) : '';
    if (!n) return pick(l, `No students${where} are below ${d.thresholdPercent}% attendance in the last ${d.windowDays} days.`, `पिछले ${d.windowDays} दिनों में${where} कोई छात्र ${d.thresholdPercent}% से कम उपस्थिति पर नहीं है।`);
    const lines = list.map((s) => `${s.name} (${cls(s.class, s.section)}): ${s.attendancePercent}% — ${pick(l, `absent ${s.daysAbsent} of ${s.daysMarked} days`, `${s.daysMarked} में से ${s.daysAbsent} दिन अनुपस्थित`)}`);
    return listReply(pick(l, `${plural(n, 'student', 'students')}${where} below ${d.thresholdPercent}% attendance (last ${d.windowDays} days):`, `पिछले ${d.windowDays} दिनों में${where} ${n} छात्र ${d.thresholdPercent}% से कम उपस्थिति पर:`), lines, l, n);
  },
  LATE_STAFF: (d, l) => {
    const list = arr<D>(d.staff);
    const n = num(d.lateCount) ?? list.length;
    if (!n) return pick(l, 'Nobody has checked in late today.', 'आज कोई देर से नहीं आया।');
    return listReply(pick(l, `${plural(n, 'staff member', 'staff members')} came late today:`, `आज ${n} कर्मचारी देर से आए:`), list.map((s) => `${s.name}${s.checkedInAt ? ` — ${s.checkedInAt}` : ''}`), l, n);
  },

  // Fees
  FEE_SUMMARY: (d, l) => num(d.totalCollected) === null ? null : [
    pick(l, `Fees: ${rupees(d.totalCollected)} collected, ${rupees(d.totalOutstanding)} outstanding (${d.collectionRate}% collected).`,
      `फीस: ${rupees(d.totalCollected)} जमा, ${rupees(d.totalOutstanding)} बाकी (${d.collectionRate}% जमा)।`),
    num(d.overdueCount) ? pick(l, `${d.overdueCount} fee records are overdue.`, `${d.overdueCount} फीस रिकॉर्ड की तारीख निकल चुकी है।`) : '',
    (d.lowestCollectionClass as D | null) ? pick(l, `Lowest collection: Class ${cls((d.lowestCollectionClass as D).class, (d.lowestCollectionClass as D).section)} at ${(d.lowestCollectionClass as D).collectionRate}%.`,
      `सबसे कम वसूली: कक्षा ${cls((d.lowestCollectionClass as D).class, (d.lowestCollectionClass as D).section)} — ${(d.lowestCollectionClass as D).collectionRate}%।`) : '',
  ].filter(Boolean).join(' '),
  TOTAL_FEES_COLLECTED: (d, l) => num(d.totalCollected) === null ? null
    : pick(l, `${rupees(d.totalCollected)} in fees has been collected so far (${d.collectionRate}% of what is due).`, `अब तक ${rupees(d.totalCollected)} फीस जमा हुई है (देय राशि का ${d.collectionRate}%)।`),
  TOTAL_FEES_OUTSTANDING: (d, l) => num(d.totalOutstanding) === null ? null
    : pick(l, `${rupees(d.totalOutstanding)} in fees is still outstanding${num(d.overdueCount) ? `; ${d.overdueCount} records are overdue` : ''}.`,
      `${rupees(d.totalOutstanding)} फीस अभी बाकी है${num(d.overdueCount) ? `; ${d.overdueCount} रिकॉर्ड की तारीख निकल चुकी है` : ''}।`),
  FEE_COLLECTION_PERCENTAGE: (d, l) => num(d.collectionRate) === null ? null
    : pick(l, `${d.collectionRate}% of fees due has been collected (${rupees(d.totalCollected)} of ${rupees((d.totalCollected as number) + (d.totalOutstanding as number))}).`,
      `देय फीस का ${d.collectionRate}% जमा हो चुका है (${rupees((d.totalCollected as number) + (d.totalOutstanding as number))} में से ${rupees(d.totalCollected)})।`),
  OVERDUE_FEES_COUNT: (d, l) => num(d.overdueCount) === null ? null
    : pick(l, `${plural(d.overdueCount as number, 'fee record is', 'fee records are')} overdue, and ${d.pendingCount} more are pending.`, `${d.overdueCount} फीस रिकॉर्ड की तारीख निकल चुकी है और ${d.pendingCount} और बाकी हैं।`),
  HIGHEST_FEE_COLLECTION_CLASS: (d, l) => {
    const c = d.highestCollectionClass as D | null;
    if (!c) return pick(l, 'No fee records found yet.', 'अभी कोई फीस रिकॉर्ड नहीं मिला।');
    return pick(l, `Class ${cls(c.class, c.section)} has the best fee collection: ${c.collectionRate}% (${rupees(c.collected)} collected, ${rupees(c.pending)} pending).`,
      `सबसे अच्छी फीस वसूली कक्षा ${cls(c.class, c.section)} की है: ${c.collectionRate}% (${rupees(c.collected)} जमा, ${rupees(c.pending)} बाकी)।`);
  },
  LOWEST_FEE_COLLECTION_CLASS: (d, l) => {
    const c = d.lowestCollectionClass as D | null;
    if (!c) return pick(l, 'No fee records found yet.', 'अभी कोई फीस रिकॉर्ड नहीं मिला।');
    return pick(l, `Class ${cls(c.class, c.section)} has the lowest fee collection: ${c.collectionRate}% (${rupees(c.pending)} still pending).`,
      `सबसे कम फीस वसूली कक्षा ${cls(c.class, c.section)} की है: ${c.collectionRate}% (${rupees(c.pending)} बाकी)।`);
  },
  FEE_DEFAULTERS: (d, l) => {
    const list = arr<D>(d.defaulters);
    const n = num(d.defaulterCount) ?? list.length;
    const where = str(d.classFilter) ? pick(l, ` in Class ${d.classFilter}`, ` कक्षा ${d.classFilter} में`) : '';
    if (!n) return pick(l, `No students${where} have fees pending.`, `${where.trim() ? `${where.trim()} ` : ''}किसी छात्र की फीस बाकी नहीं है।`);
    const lines = list.map((s) => `${s.name} (${cls(s.class, s.section)}): ${rupees(s.outstanding)}${num(s.ofWhichOverdue) ? pick(l, `, ${rupees(s.ofWhichOverdue)} overdue`, `, ${rupees(s.ofWhichOverdue)} की तारीख निकल चुकी`) : ''}`);
    return listReply(pick(l, `${plural(n, 'student has', 'students have')} fees pending${where}, ${rupees(d.totalOutstanding)} in all. Biggest dues first:`, `${where.trim() ? `${where.trim()} ` : ''}${n} छात्रों की फीस बाकी है, कुल ${rupees(d.totalOutstanding)}। सबसे बड़ी राशि पहले:`), lines, l, n);
  },
  FEE_COLLECTION_PERIOD: (d, l, q) => {
    const today = d.collectedToday as D | undefined;
    const month = d.collectedThisMonth as D | undefined;
    if (!today || !month) return null;
    const monthFirst = /\b(month|mahine|महीने)\b/i.test(q);
    const t = pick(l, `Today: ${rupees(today.amount)} from ${plural(num(today.payments) ?? 0, 'payment', 'payments')}.`, `आज: ${rupees(today.amount)} (${today.payments} भुगतान)।`);
    const m = pick(l, `This month: ${rupees(month.amount)} from ${plural(num(month.payments) ?? 0, 'payment', 'payments')}.`, `इस महीने: ${rupees(month.amount)} (${month.payments} भुगतान)।`);
    const payers = arr<D>(d.payersToday);
    if (Array.isArray(d.payersToday)) {
      if (!payers.length) return pick(l, `Nobody has paid fees today. ${m}`, `आज किसी ने फीस जमा नहीं की। ${m}`);
      const lines = payers.map((p) => `${p.name}${p.class ? ` (${cls(p.class, p.section)})` : ''}: ${rupees(p.amount)}${p.mode ? `, ${(l.hi && VALUES_HI[String(p.mode)]) || p.mode}` : ''}`);
      return listReply(pick(l, `Paid today, ${rupees(today.amount)} in all:`, `आज जमा हुई फीस, कुल ${rupees(today.amount)}:`), lines, l, num(today.payments) ?? payers.length);
    }
    return monthFirst ? `${m} ${t}` : `${t} ${m}`;
  },
  FEE_TREND: (d, l) => {
    const now = d.thisMonthSoFar as D | undefined;
    const prev = d.lastMonthSameDays as D | undefined;
    const y = d.paidYesterday as D | undefined;
    if (!now || !prev) return null;
    const change = num(d.changeVsLastMonthSameDays) ?? 0;
    return pick(l,
      `${now.month} so far: ${rupees(now.amount)}, ${change >= 0 ? 'up' : 'down'} ${rupees(Math.abs(change))} on the same days of ${prev.month} (${rupees(prev.amount)}).${y ? ` Yesterday: ${rupees(y.amount)} from ${y.payments} payments.` : ''}`,
      `${now.month} में अब तक: ${rupees(now.amount)}, ${prev.month} के इन्हीं दिनों (${rupees(prev.amount)}) से ${rupees(Math.abs(change))} ${change >= 0 ? 'ज़्यादा' : 'कम'}।${y ? ` कल: ${rupees(y.amount)} (${y.payments} भुगतान)।` : ''}`);
  },

  // Admissions & front office
  TODAYS_ENQUIRIES: (d, l) => {
    const list = arr<D>(d.enquiries);
    const n = num(d.count) ?? list.length;
    const span = typeof d.rangeLabel === 'string' ? d.rangeLabel : null;
    if (!n) return span ? pick(l, `No new admission enquiries ${span}.`, `${span} कोई नई प्रवेश पूछताछ नहीं आई।`) : pick(l, 'No new admission enquiries today.', 'आज कोई नई प्रवेश पूछताछ नहीं आई।');
    return listReply(span ? pick(l, `${plural(n, 'new enquiry', 'new enquiries')} ${span}:`, `${span} ${n} नई पूछताछ:`) : pick(l, `${plural(n, 'new enquiry', 'new enquiries')} today:`, `आज ${n} नई पूछताछ:`), list.map((e) => `${e.studentName}${pick(l, ` for Class ${e.interestedClass}`, `, कक्षा ${e.interestedClass}`)} — ${e.parentName}${e.source ? ` (${(l.hi && VALUES_HI[String(e.source)]) || e.source})` : ''}`), l, n);
  },
  PENDING_FOLLOWUPS: (d, l) => {
    const list = arr<D>(d.followUps);
    const n = num(d.count) ?? list.length;
    if (!n) return pick(l, 'No admission follow-ups are due.', 'कोई प्रवेश फॉलो-अप बाकी नहीं है।');
    return listReply(pick(l, `${plural(n, 'follow-up is', 'follow-ups are')} due or overdue:`, `${n} फॉलो-अप बाकी हैं:`), list.map((f) => `${f.studentName} — ${f.parentName}${f.parentPhone ? `, ${f.parentPhone}` : ''}${f.followUpDate ? pick(l, ` (due ${f.followUpDate})`, ` (तारीख ${f.followUpDate})`) : ''}`), l, n);
  },
  DOCUMENTS_PENDING: (d, l) => {
    const list = arr<D>(d.enquiries);
    const n = num(d.count) ?? list.length;
    if (!n) return pick(l, 'No admissions are waiting on documents.', 'किसी प्रवेश के दस्तावेज़ बाकी नहीं हैं।');
    return listReply(pick(l, `${plural(n, 'admission is', 'admissions are')} waiting on documents:`, `${n} प्रवेश दस्तावेज़ों की प्रतीक्षा में:`), list.map((e) => `${e.studentName} (${pick(l, 'Class', 'कक्षा')} ${e.interestedClass}) — ${e.parentName}`), l, n);
  },
  ADMISSION_STATUS: (d, l) => {
    const stages = Object.entries((d.byStage as Record<string, number>) ?? {});
    if (!num(d.total)) return pick(l, 'There are no admission enquiries yet.', 'अभी कोई प्रवेश पूछताछ नहीं है।');
    return listReply(pick(l, `${d.total} admission enquiries in the pipeline:`, `पाइपलाइन में ${d.total} प्रवेश पूछताछ:`), stages.map(([k, v]) => `${(l.hi && VALUES_HI[k]) || k.replace(/_/g, ' ')}: ${v}`), l);
  },

  // Staff
  TEACHERS_ON_LEAVE: (d, l) => {
    const days = arr<D>(d.days);
    if (!days.length) return null;
    return days.map((day) => {
      const list = arr<D>(day.onLeave);
      const named = str(day.day) === 'today' || str(day.day) === 'tomorrow' ? (day.day as string) : null;
      const when = l.hi ? (named === 'today' ? 'आज' : named === 'tomorrow' ? 'कल' : `${day.date} को`) : named ?? `on ${day.date}`;
      if (!list.length) return pick(l, `Nobody is on approved leave ${when}.`, `${when} कोई स्वीकृत छुट्टी पर नहीं है।`);
      return listReply(pick(l, `${plural(list.length, 'teacher is', 'teachers are')} on leave ${when}:`, `${when} ${list.length} शिक्षक छुट्टी पर हैं:`),
        list.map((t) => `${t.name} — ${t.type}${t.reason ? ` (${t.reason})` : ''}`), l);
    }).join('\n');
  },
  PENDING_LEAVE_REQUESTS: (d, l) => {
    const list = arr<D>(d.requests);
    const n = num(d.pendingCount) ?? list.length;
    if (!n) return pick(l, 'No leave requests are waiting for approval.', 'कोई छुट्टी अनुरोध स्वीकृति के लिए बाकी नहीं है।');
    return listReply(pick(l, `${plural(n, 'leave request is', 'leave requests are')} waiting for you:`, `${n} छुट्टी अनुरोध आपकी स्वीकृति के लिए बाकी हैं:`),
      list.map((r) => `${r.teacher} — ${r.type}, ${r.from}${r.to && r.to !== r.from ? pick(l, ` to ${r.to}`, ` से ${r.to}`) : ''}${r.reason ? ` (${r.reason})` : ''}`), l, n);
  },
  TEACHER_PROFILE: (d, l) => {
    if (d.found === false) return str(d.note);
    return arr<D>(d.teachers).map((t) => {
      const today = String((t.attendanceToday as D | undefined)?.status ?? '');
      const month = (t.attendanceLast30Days ?? {}) as D;
      const plans = arr<D>(t.syllabus);
      const behind = plans.reduce((n, p) => n + (num(p.behindDays) ?? 0), 0);
      const state = today.startsWith('not checked in') ? pick(l, 'not checked in yet', 'अभी चेक-इन नहीं') : today === 'late' ? pick(l, 'came late', 'देर से आए') : today === 'absent' ? pick(l, 'absent', 'अनुपस्थित') : pick(l, 'present', 'उपस्थित');
      return [
        `${t.teacher} — ${arr(t.subjects).join(', ') || pick(l, 'no subject set', 'विषय दर्ज नहीं')}${arr(t.classes).length ? ` (${arr(t.classes).join(', ')})` : ''}`,
        pick(l, `Today: ${state}.`, `आज: ${state}।`),
        pick(l, `Last 30 days: ${month.present ?? 0} present, ${month.late ?? 0} late, ${month.absent ?? 0} absent.`, `पिछले 30 दिन: ${month.present ?? 0} उपस्थित, ${month.late ?? 0} देर से, ${month.absent ?? 0} अनुपस्थित।`),
        plans.length ? pick(l, behind ? `Lesson plan: ${behind} days behind.` : 'Lesson plan: on track.', behind ? `पाठ योजना: ${behind} दिन पीछे।` : 'पाठ योजना: समय पर।') : '',
      ].filter(Boolean).join('\n');
    }).join('\n\n');
  },
  TEACHER_SCHEDULE: (d, l) => {
    if (d.found === false) return str(d.note);
    if (d.isSchoolDay === false) return pick(l, `${d.date} is not a school day.`, `${d.date} को स्कूल नहीं है।`);
    const free = arr<string>(d.freePeriods);
    const busy = arr<D>(d.schedule).filter((p) => p.teaching).map((p) => `${p.period} (${p.time}): ${p.teaching}`);
    const head = pick(l, `${d.teacher} on ${d.date}: teaching ${d.periodsTeaching} periods, free in ${free.length ? free.join(', ') : 'none'}.`,
      `${d.teacher}, ${d.date}: ${d.periodsTeaching} पीरियड पढ़ा रहे हैं, खाली: ${free.length ? free.join(', ') : 'कोई नहीं'}।`);
    const other = arr<string>(d.otherMatches);
    return listReply(head + (other.length ? pick(l, ` (Also matched: ${other.join(', ')}.)`, ` (इनसे भी मिलता है: ${other.join(', ')}।)`) : ''), busy, l);
  },
  FREE_TEACHERS_IN_PERIOD: (d, l) => {
    if (d.found === false) return str(d.note);
    const list = arr<D>(d.freeTeachers);
    const n = num(d.freeCount) ?? list.length;
    if (!n) return pick(l, `No teacher is free in ${d.period} on ${d.date}.`, `${d.date} को ${d.period} में कोई शिक्षक खाली नहीं है।`);
    return listReply(pick(l, `${plural(n, 'teacher is', 'teachers are')} free in ${d.period} (${d.time}) on ${d.date}:`, `${d.date} को ${d.period} (${d.time}) में ${n} शिक्षक खाली हैं:`),
      list.map((t) => `${t.name}${arr(t.subjects).length ? ` (${arr(t.subjects).join(', ')})` : ''}`), l, n);
  },
  SUBSTITUTIONS_TODAY: (d, l) => {
    if (d.isSchoolDay === false) return pick(l, `${d.date} is not a school day.`, `${d.date} को स्कूल नहीं है।`);
    const list = arr<D>(d.periods);
    const n = num(d.periodsNeedingCover) ?? list.length;
    const away = arr<D>(d.teachersAway);
    if (!n) {
      return away.length
        ? pick(l, `${plural(away.length, 'teacher is', 'teachers are')} away on ${d.date}, but none of their periods${d.scope !== 'whole school' ? ` in ${d.scope}` : ''} need cover.`, `${d.date} को ${away.length} शिक्षक अनुपस्थित हैं, पर किसी पीरियड को सब्स्टीट्यूट नहीं चाहिए।`)
        : pick(l, `No teacher is on leave or absent on ${d.date}${d.scope !== 'whole school' ? ` for ${d.scope}` : ''}, so no substitutes are needed.`, `${d.date} को कोई शिक्षक छुट्टी पर नहीं है, सब्स्टीट्यूट की ज़रूरत नहीं।`);
    }
    const open = num(d.uncovered) ?? 0;
    const head = pick(l, `${plural(n, 'period needs', 'periods need')} cover on ${d.date}${d.scope !== 'whole school' ? ` (${d.scope})` : ''}${open ? ` — ${open} still without a substitute` : ', all covered'}:`,
      `${d.date} को ${n} पीरियड में सब्स्टीट्यूट चाहिए${open ? ` — ${open} अभी खाली` : ', सब भरे'}:`);
    return listReply(head, list.map((x) => `${x.period} · ${x.class} ${x.subject} (${x.teacher}, ${x.reason}) → ${x.substitute ?? pick(l, 'no substitute yet', 'कोई नहीं')}`), l, n);
  },
  SUBSTITUTE_LEADERBOARD: (d, l) => {
    const list = arr<D>(d.teachers);
    if (!list.length) return pick(l, `No substitute periods were taken in the last ${d.windowDays} days.`, `पिछले ${d.windowDays} दिनों में कोई सब्स्टीट्यूट पीरियड नहीं लिया गया।`);
    return listReply(pick(l, `Substitute periods in the last ${d.windowDays} days (${d.totalSubstitutePeriods} in all):`, `पिछले ${d.windowDays} दिनों के सब्स्टीट्यूट पीरियड (कुल ${d.totalSubstitutePeriods}):`),
      list.map((t) => `${t.name}: ${t.substitutePeriods}`), l);
  },

  // Students & results
  TOP_BOTTOM_STUDENTS: (d, l) => {
    const list = arr<D>(d.students);
    if (!list.length) return str(d.note) ?? pick(l, 'No marks found for that.', 'उसके लिए कोई अंक नहीं मिले।');
    const f = (d.filter as D) ?? {};
    const scope = [f.class ? `Class ${cls(f.class, f.section)}` : '', str(f.subject) ?? '', str(f.exam) ?? '', d.schoolYear ? pick(l, 'last year', 'पिछला साल') : ''].filter(Boolean).join(', ');
    const low = d.ranking === 'lowest';
    return listReply(pick(l, `${low ? 'Lowest' : 'Top'} ${list.length}${scope ? ` — ${scope}` : ''} (average %):`, `${low ? 'सबसे कम' : 'शीर्ष'} ${list.length}${scope ? ` — ${scope}` : ''} (औसत %):`),
      list.map((s) => `${s.rank}. ${s.name} (${cls(s.class, s.section)}): ${s.averagePercent}%`), l);
  },
  FAILED_STUDENTS: (d, l) => {
    const list = arr<D>(d.students);
    const n = num(d.distinctStudents) ?? list.length;
    if (!n) return pick(l, 'No students have failed for that filter.', 'इस फ़िल्टर में कोई छात्र फेल नहीं हुआ।');
    return listReply(pick(l, `${plural(n, 'student has', 'students have')} failed (${d.failedEntries} subject results):`, `${n} छात्र फेल हुए (${d.failedEntries} विषय परिणाम):`),
      list.map((s) => `${s.name} (${cls(s.class, s.section)}) — ${s.subject}${s.exam ? `, ${s.exam}` : ''}: ${s.percent}%`), l, num(d.failedEntries) ?? undefined);
  },
  RESULTS_ANALYSIS: (d, l) => {
    const o = d.overall as D | null;
    if (!o) return str(d.note) ?? pick(l, 'No marks found for that.', 'उसके लिए कोई अंक नहीं मिले।');
    const subj = arr<D>(d.subjectsWeakestFirst);
    const classes = arr<D>(d.classes);
    const head = (d.schoolYear ? pick(l, 'Last school year: ', 'पिछला साल: ') : '') + pick(l, `Overall average ${o.averagePercent}%${o.passPercent !== null ? `, pass rate ${o.passPercent}%` : ''} (${o.entries} results).`,
      `कुल औसत ${o.averagePercent}%${o.passPercent !== null ? `, पास प्रतिशत ${o.passPercent}%` : ''} (${o.entries} परिणाम)।`);
    const lines = [
      ...(subj.length ? [pick(l, `Weakest subjects: ${subj.slice(0, 3).map((s) => `${s.key} ${s.averagePercent}%`).join(', ')}`, `सबसे कमज़ोर विषय: ${subj.slice(0, 3).map((s) => `${s.key} ${s.averagePercent}%`).join(', ')}`)] : []),
      ...(classes.length > 1 ? classes.map((c) => `${c.key}: ${pick(l, 'avg', 'औसत')} ${c.averagePercent}%${c.passPercent !== null ? `, ${pick(l, 'pass', 'पास')} ${c.passPercent}%` : ''}`) : []),
    ];
    return listReply(head, lines, l);
  },
  CLASS_STRENGTH_ROSTER: (d, l, q) => {
    if (num(d.totalStudents) !== null) {
      return listReply(pick(l, `${d.totalStudents} students in the school:`, `स्कूल में ${d.totalStudents} छात्र:`), arr<D>(d.classes).map((c) => `${cls(c.class, c.section)}: ${c.students}`), l);
    }
    const sections = arr<D>(d.perSection);
    const head = pick(l, `Class ${d.classFilter} has ${d.strength} students${sections.length > 1 ? ` (${sections.map((s) => `${s.section}: ${s.students}`).join(', ')})` : ''}.`,
      `कक्षा ${d.classFilter} में ${d.strength} छात्र हैं${sections.length > 1 ? ` (${sections.map((s) => `${s.section}: ${s.students}`).join(', ')})` : ''}।`);
    const gender = num(d.boys) !== null && num(d.girls) !== null
      ? pick(l, ` ${plural(num(d.boys) ?? 0, 'boy', 'boys')} and ${plural(num(d.girls) ?? 0, 'girl', 'girls')}.`, ` ${d.boys} लड़के और ${d.girls} लड़कियाँ।`)
      : '';
    const students = arr<D>(d.students);
    const filter = str(d.genderFilter);
    if (filter) {
      if (!students.length) return head + gender;
      const title = pick(l, `The ${filter} in class ${d.classFilter}:`, `कक्षा ${d.classFilter} की ${filter === 'girls' ? 'लड़कियाँ' : 'लड़के'}:`);
      return withNote([head + gender, [title, ...students.map((s, i) => `${i + 1}. ${s.name}${sections.length > 1 ? ` (${s.section})` : ''}`)].join('\n')].join('\n\n'), d);
    }
    if (!students.length || !WANTS_NAMES.test(q)) return head + gender;
    // Names were asked for: every student, under a heading per section.
    const names = [...new Set(students.map((s) => str(s.section) ?? ''))].map((section) => {
      const rows = students.filter((s) => (str(s.section) ?? '') === section).map((s, i) => `${i + 1}. ${s.name}`);
      return [...(sections.length > 1 ? [pick(l, `Section ${section}`, `सेक्शन ${section}`)] : []), ...rows].join('\n');
    });
    return withNote([head, ...names].join('\n\n'), d);
  },
  // One student — only the sections the question asked about are in the data.
  STUDENT_LOOKUP: (d, l) => {
    if (d.found === false) return str(d.message) ?? str(d.note);
    const matches = arr<D>(d.matches);
    if (matches.length !== 1) return null; // several matches are handled by the "which one?" question upstream
    const m = matches[0];
    const who = `${m.name} (${cls(m.class, m.section)}${m.rollNumber ? pick(l, `, roll ${m.rollNumber}`, `, रोल ${m.rollNumber}`) : ''})`;
    const parts: string[] = [];
    const a = m.attendance as D | undefined;
    if (a) {
      const p = a.period as D | undefined;
      if (str(a.note) && num(a.markedDays) !== null && (a.markedDays as number) <= 1) parts.push(String(a.note));
      else if (!num(a.markedDays)) parts.push(pick(l, `No attendance recorded${p ? ` in ${p.label}` : ''}.`, `${p ? `${p.label} में ` : ''}कोई उपस्थिति दर्ज नहीं है।`));
      else {
        parts.push(pick(l,
          `Attendance ${p ? `(${p.label}, ${p.from} to ${p.to})` : ''}: ${a.attendancePercent}% — present ${a.presentDays}, late ${a.lateDays}, half day ${a.halfDays}, approved leave ${a.approvedLeaveDays}, absent ${a.absentDays} of ${a.markedDays} marked days.`,
          `उपस्थिति ${p ? `(${p.label}, ${p.from} से ${p.to})` : ''}: ${a.attendancePercent}% — ${a.markedDays} दिनों में उपस्थित ${a.presentDays}, देर ${a.lateDays}, आधा दिन ${a.halfDays}, स्वीकृत छुट्टी ${a.approvedLeaveDays}, अनुपस्थित ${a.absentDays}।`));
        if (arr(a.absentDates).length) parts.push(pick(l, `Absent on: ${arr<string>(a.absentDates).slice(0, 10).join(', ')}.`, `अनुपस्थित तिथियाँ: ${arr<string>(a.absentDates).slice(0, 10).join(', ')}।`));
        if (str(a.note)) parts.push(String(a.note));
      }
    }
    if (Array.isArray(m.marks)) {
      const marks = arr<D>(m.marks);
      parts.push(marks.length
        ? listReply(pick(l, 'Marks:', 'अंक:'), marks.map((x) => `${x.exam}, ${x.subject}: ${x.total ?? '—'}${num(x.percentage) !== null ? ` (${x.percentage}%)` : ''}${x.grade ? `, grade ${x.grade}` : ''}${x.result ? `, ${x.result}` : ''}`), l)
        : pick(l, 'No marks recorded yet.', 'अभी कोई अंक दर्ज नहीं हैं।'));
    }
    const f = m.fees as D | undefined;
    if (f) {
      parts.push(num(f.totalOutstanding)
        ? pick(l, `Fees pending: ${rupees(f.totalOutstanding)} across ${plural(num(f.pendingRecords) ?? 0, 'record', 'records')}.`, `फीस बाकी: ${rupees(f.totalOutstanding)} (${f.pendingRecords} रिकॉर्ड)।`)
        : pick(l, 'No fees pending.', 'कोई फीस बाकी नहीं है।'));
    }
    if (str(m.parentName)) parts.unshift(pick(l, `Father: ${m.parentName}.`, `पिता: ${m.parentName}।`));
    return parts.length ? `${who}\n${parts.join('\n')}` : who;
  },
  BIRTHDAYS_TODAY: (d, l) => {
    const students = arr<D>(d.studentBirthdays).map((s) => `${s.name} (${cls(s.class, s.section)})`);
    const teachers = arr<string>(d.teacherBirthdays).map((t) => `${t} (${pick(l, 'staff', 'स्टाफ')})`);
    const all = [...teachers, ...students];
    if (!all.length) return pick(l, 'No student or staff birthdays today.', 'आज किसी छात्र या स्टाफ का जन्मदिन नहीं है।');
    return listReply(pick(l, `${plural(all.length, 'birthday', 'birthdays')} today:`, `आज ${all.length} जन्मदिन:`), all, l);
  },
};

// ── Generic rendering for everything without a bespoke template ─────────────
const TITLES: Record<string, [string, string]> = {
  ALL_STAFF_ATTENDANCE: ["Today's staff attendance", 'आज की स्टाफ उपस्थिति'],
  SYLLABUS_PROGRESS: ['Syllabus progress (most behind first)', 'पाठ्यक्रम प्रगति (सबसे पीछे पहले)'],
  UPCOMING_EXAMS: ['Upcoming exams', 'आगामी परीक्षाएँ'],
  EXAMS_MISSING_MARKS: ['Exams with marks not yet entered', 'जिन परीक्षाओं के अंक अभी दर्ज नहीं हुए'],
  PENDING_TEST_APPROVALS: ['Tests waiting for your approval', 'आपकी स्वीकृति के लिए बाकी टेस्ट'],
  VISITORS_TODAY: ["Today's visitors", 'आज के आगंतुक'],
  PENDING_FOLLOW_UPS: ['Follow-ups due or missed', 'बाकी फॉलो-अप'],
  PENDING_ADMISSION_FORMS: ['Admission forms pending', 'बाकी प्रवेश फॉर्म'],
  INTERVIEWS_SCHEDULED: ['Upcoming interviews', 'आगामी इंटरव्यू'],
  HIRING_POSITIONS: ['Open positions', 'खुले पद'],
  HOMEWORK_STATUS: ['Homework today', 'आज का होमवर्क'],
  BEHAVIOR_SUMMARY: ['Behaviour records (last 30 days)', 'व्यवहार रिकॉर्ड (पिछले 30 दिन)'],
  TRANSPORT_SUMMARY: ['Transport', 'परिवहन'],
  PAYROLL_SUMMARY: ['Salary this month', 'इस महीने का वेतन'],
  EXPENSE_SUMMARY: ['Expenses this month', 'इस महीने के खर्च'],
  STOCK_AND_ASSETS: ['Stock and assets', 'स्टॉक और संपत्ति'],
  PLAN_COMPLIANCE: ["Today's academic-plan ticks", 'आज की अकादमिक प्लान स्थिति'],
  OPEN_MAINTENANCE: ['Open maintenance requests', 'खुले मरम्मत अनुरोध'],
  PENDING_PURCHASES_EXPENSES: ['Purchases and expenses waiting for approval', 'स्वीकृति के लिए बाकी खरीद और खर्च'],
  UPCOMING_EVENTS: ['Upcoming events and holidays', 'आगामी कार्यक्रम और छुट्टियाँ'],
  TEACHER_PROFILE: ['Teacher profile', 'शिक्षक प्रोफ़ाइल'],
  ATTENDANCE_TREND: ['Attendance trend', 'उपस्थिति का रुझान'],
  WHATSAPP_CALLING_STATUS: ['Messaging and calling status', 'मैसेजिंग और कॉलिंग स्थिति'],
  ACCOUNT_LOGS: ['Recent account activity', 'हाल की खाता गतिविधि'],
};

const MONEY_KEY = /amount|salary|outstanding|collected|paid|pending(?:Due)?Amount|balance|owed|total(?:Salary|Expense|Spent|Spend)|spen[dt]|estimated|expensesTotal|cost|value|price|fee/i;
const HIDDEN_KEY = /^(?:_id|id|schoolId|filter|found|note|message|windowDays|truncated)$|Id$|Truncated$/;
const NAME_KEYS = ['name', 'teacher', 'student', 'studentName', 'candidate', 'title', 'item', 'requestNo', 'visitorName', 'fullName', 'class', 'key', 'subject', 'period'];

const label = (k: string, l: Lang) => (l.hi && (LABELS_HI[k] ?? VALUES_HI[k])) || k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
/** A stored timestamp, said the way a person in India reads a clock: "26 Dec 2026, 11:00 am". */
const when = (iso: string) => {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? iso : t.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
};

function scalar(k: string, v: unknown, l: Lang): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return MONEY_KEY.test(k) && v >= 100 ? rupees(v) : String(v);
  if (typeof v === 'boolean') return pick(l, v ? 'yes' : 'no', v ? 'हाँ' : 'नहीं');
  if (typeof v === 'string') return ISO_TIME.test(v) ? when(v) : (l.hi && VALUES_HI[v]) || v;
  if (Array.isArray(v) && v.every((x) => typeof x !== 'object')) return v.length ? v.join(', ') : null;
  return null;
}

function itemLine(item: unknown, l: Lang): string {
  if (typeof item !== 'object' || item === null) return String(item);
  const o = item as D;
  const nameKey = NAME_KEYS.find((k) => str(o[k]) || typeof o[k] === 'number');
  const headText = nameKey ? String(o[nameKey]) : '';
  const head = (l.hi && VALUES_HI[headText]) || headText;
  const rest = Object.entries(o)
    .filter(([k]) => k !== nameKey && !HIDDEN_KEY.test(k))
    .map(([k, v]) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const inner = Object.entries(v as D).map(([ik, iv]) => (scalar(ik, iv, l) ? `${label(ik, l).toLowerCase()} ${scalar(ik, iv, l)}` : null)).filter(Boolean);
        return inner.length ? `${label(k, l).toLowerCase()}: ${inner.join(', ')}` : null;
      }
      const s = scalar(k, v, l);
      return s ? `${label(k, l).toLowerCase()} ${s}` : null;
    })
    .filter(Boolean)
    .slice(0, 8);
  return [head, rest.join(', ')].filter(Boolean).join(' — ');
}

/** Faithful plain rendering of any fetched data: headline numbers first, then each list. Adds nothing. */
export function renderGeneric(intentId: string, data: unknown, hindi: boolean): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as D;
  const l = { hi: hindi };
  if (d.found === false) return str(d.note) ?? str(d.message);
  const [en, hi] = TITLES[intentId] ?? ['Here is what the records show', 'रिकॉर्ड के अनुसार'];
  const facts: string[] = [];
  const sections: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (HIDDEN_KEY.test(k) || k === 'date') continue;
    if (Array.isArray(v) && v.some((x) => typeof x === 'object')) {
      sections.push(v.length ? `${label(k, l)} (${v.length}):\n${bullets(v.map((x) => itemLine(x, l)), l)}` : `${label(k, l)}: ${pick(l, 'none', 'कोई नहीं')}`);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      const inner = Object.entries(v as D).map(([ik, iv]) => (scalar(ik, iv, l) ? `${label(ik, l).toLowerCase()} ${scalar(ik, iv, l)}` : null)).filter(Boolean);
      if (inner.length) facts.push(`${label(k, l)}: ${inner.join(', ')}`);
    } else {
      const s = scalar(k, v, l);
      if (s) facts.push(`${label(k, l)}: ${s}`);
    }
  }
  const body = [facts.length ? facts.join('. ') + '.' : '', ...sections].filter(Boolean).join('\n');
  if (!body) return str(d.note) ?? pick(l, `${en}: nothing to show right now.`, `${hi}: अभी दिखाने के लिए कुछ नहीं है।`);
  return withNote(`${pick(l, en, hi)}:\n${body}`, d);
}

/** Bespoke template when one exists and fits the data; otherwise null. */
export function renderTemplate(intentId: string, data: unknown, hindi: boolean, question = ''): string | null {
  if (!data || typeof data !== 'object') return null;
  const t = T[intentId];
  if (!t) return null;
  try {
    return t(data as D, { hi: hindi, all: WANTS_FULL_LIST.test(question) }, question);
  } catch {
    return null;
  }
}

/**
 * The Principal asked for reasoning, not a lookup: why / explain / compare /
 * suggest / analyse / what should I do. Only these replies are written by a model.
 */
const WRITE_UP = /\b(why|explain|reason|suggest\w*|recommend\w*|advice|advise|insight\w*|analy[sz]e|interpret|what\s+should|how\s+(?:can|do|should)\s+(?:we|i)|improve|kyu|kyun|kyon|kaise\s+sudhar|sujhav|samjhao)\b|क्यों|सुझाव|समझाओ/i;

export function needsModelWriteUp(question: string): boolean {
  return WRITE_UP.test(question);
}
