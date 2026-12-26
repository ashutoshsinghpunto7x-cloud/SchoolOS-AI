// ── Answering what happened on a day, straight from the records ─────────────
// No model. Every reply opens with the day it is about, so one day's records can
// never pass as another's, and says when nothing was recorded.

import { AcademicPlan } from '../academic-plan/academic-plan.model';
import { attendanceRepository } from '../attendance/attendance.repository';
import { Employee } from '../employees/employee.model';
import { Enquiry } from '../enquiries/enquiry.model';
import { SchoolEvent } from '../events/event.model';
import { ExpenseRecord } from '../expenses/expense.model';
import { LeaveRequest } from '../leave-requests/leave-request.model';
import { SchoolPost } from '../school-posts/school-post.model';
import { Student } from '../students/student.model';
import { Teacher } from '../teachers/teacher.model';
import { VisitorAppointment } from '../visitors/visitor-appointment.model';
import { Visitor } from '../visitors/visitor.model';
import { classNameVariants } from '../../lib/class-name';
import type { AuthContext } from '../../lib/auth-context';
import { shiftDays } from './date-range';
import { byClass, cap, dates, dayName, list, spanName } from './day-answer.data';
import { resolveNames } from './nlu/name-index';
import { planTeacherNames } from './plan-teacher-names';
import { escapeRegex } from './query-params';
import type { RecordQuestion, RecordSubject } from './record-question';
import { VALUES_HI } from './reply-labels-hi';
import { subjectPattern } from './subject-name';

interface Ask { ctx: AuthContext; q: RecordQuestion; hindi: boolean; today: string; from: string; to: string; span: string; person: string | null }

const MAX_ROWS = 2000;
const IST = 330 * 60000;
/** The school's days run on Indian time, wherever the server is. */
const between = (a: Ask) => ({ $gte: new Date(`${a.from}T00:00:00+05:30`), $lte: new Date(`${a.to}T23:59:59.999+05:30`) });
const dayOf = (d: Date) => new Date(new Date(d).getTime() + IST).toISOString().slice(0, 10);
const isRange = (a: Ask) => a.q.when.kind === 'range';
const say = (a: Ask, en: string, hi: string) => (a.hindi ? hi : en);
const short = (a: Ask, date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString(a.hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** In a week or a month, each line needs its own date. */
const on = (a: Ask, date: string) => (isRange(a) ? ` (${short(a, date)})` : '');
const value = (a: Ask, v?: string) => (v ? (a.hindi && VALUES_HI[v]) || v.replace(/_/g, ' ') : '');
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const head = (a: Ask, en: string, hi: string) => `${a.hindi ? a.span : cap(a.span)}: ${say(a, en, hi)}`;
const withList = (a: Ask, title: string, lines: string[]) => `${title}\n${list(lines, a.hindi)}`;
const s = (n: number) => (n === 1 ? '' : 's');
const tally = (values: string[]) => {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].sort((x, y) => y[1] - x[1]);
};

async function visitors(a: Ask): Promise<string> {
  const base = { schoolId: a.ctx.schoolId, isDeleted: false, ...(a.person ? { personToVisit: new RegExp(escapeRegex(a.person), 'i') } : {}) };
  if (a.from > a.today) {
    const booked = await VisitorAppointment.find({ ...base, status: 'scheduled', scheduledFor: between(a) }).sort({ scheduledFor: 1 }).limit(MAX_ROWS)
      .select('visitorName purpose personToVisit scheduledFor').lean<{ visitorName: string; purpose: string; personToVisit: string; scheduledFor: Date }[]>();
    if (!booked.length) return head(a, 'no visitor appointments are booked.', 'किसी विज़िटर का अपॉइंटमेंट तय नहीं है।');
    return withList(a, head(a, `${booked.length} visitor appointment${s(booked.length)} booked:`, `${booked.length} विज़िटर का अपॉइंटमेंट तय है:`),
      booked.map((v) => `${v.visitorName} — ${value(a, v.purpose)}, ${say(a, `to meet ${v.personToVisit}`, `${v.personToVisit} से मिलना है`)}${on(a, dayOf(v.scheduledFor))}`));
  }
  const rows = await Visitor.find({ ...base, checkInTime: between(a) }).sort({ checkInTime: 1 }).limit(MAX_ROWS)
    .select('name purpose personToVisit status checkInTime').lean<{ name: string; purpose: string; personToVisit: string; status: string; checkInTime: Date }[]>();
  const whom = a.person ? say(a, ` to meet ${a.person}`, ` ${a.person} से मिलने`) : '';
  if (!rows.length) return head(a, `no visitors${whom} were recorded.`, `${whom.trim() ? `${whom.trim()} ` : ''}कोई विज़िटर दर्ज नहीं है।`);
  const waiting = a.to === a.today ? rows.filter((v) => v.status === 'waiting').length : 0;
  const title = head(a, `${rows.length} visitor${s(rows.length)} came${whom}`, `${whom.trim() ? `${whom.trim()} ` : ''}${rows.length} विज़िटर ${rows.length === 1 ? 'आया' : 'आए'}`)
    + (waiting ? say(a, `, ${waiting} still waiting`, `, ${waiting} अभी प्रतीक्षा में`) : '');
  if (a.q.ask === 'count') return `${title} (${tally(rows.map((v) => v.purpose)).map(([p, n]) => `${value(a, p)} ${n}`).join(', ')})${say(a, '.', '।')}`;
  const time = (d: Date) => new Date(d).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
  return withList(a, `${title}:`, rows.map((v) => `${v.name} — ${value(a, v.purpose)}, ${say(a, `to meet ${v.personToVisit}`, `${v.personToVisit} से मिले`)}, ${isRange(a) ? short(a, dayOf(v.checkInTime)) : time(v.checkInTime)}`));
}

/** A Sunday, or a school holiday by name. */
async function closedFor(a: Ask, date: string): Promise<string | null> {
  const holiday = await SchoolEvent.findOne({
    schoolId: a.ctx.schoolId, isDeleted: false, eventType: 'holiday', status: { $ne: 'cancelled' },
    startDate: { $lte: new Date(`${date}T23:59:59.999Z`) }, endDate: { $gte: new Date(`${date}T00:00:00.000Z`) },
  }).select('title').lean<{ title: string }>();
  if (holiday) return holiday.title;
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0 ? say(a, 'Sunday', 'रविवार') : null;
}

async function homework(a: Ask): Promise<string> {
  const { q } = a;
  const query: Record<string, unknown> = { schoolId: a.ctx.schoolId, isDeleted: false, kind: 'homework' };
  if (q.due) query.dueDate = { $gte: a.from, $lte: a.to }; else query.createdAt = between(a);
  if (q.lesson) query.subject = subjectPattern(q.lesson);
  if (a.person) query.createdByName = new RegExp(escapeRegex(a.person), 'i');
  const all = await SchoolPost.find(query).sort({ createdAt: 1 }).limit(MAX_ROWS)
    .select('title subject classes createdByName dueDate createdAt').lean<{ title: string; subject?: string; classes: { class: string; section: string }[]; createdByName: string; dueDate?: string; createdAt: Date }[]>();
  const variants = q.className ? new Set(classNameVariants(q.className).map((v) => v.toLowerCase())) : null;
  const inScope = (c: { class: string; section: string }) => (!variants || variants.has(c.class.toLowerCase())) && (!q.section || c.section.toUpperCase() === q.section);
  const posts = all.filter((p) => !p.classes.length || p.classes.some(inScope));
  const room = q.className ? say(a, ` for class ${q.className}${q.section ?? ''}`, `कक्षा ${q.className}${q.section ?? ''} में `) : '';
  const by = a.person ? say(a, ` by ${a.person}`, `${a.person} का `) : '';
  const lesson = q.lesson ? say(a, `${q.lesson} `, `${q.lesson} का `) : '';
  const closed = !isRange(a) && !q.due ? await closedFor(a, a.from) : null;
  if (!posts.length) {
    const why = closed ? say(a, ` It was a holiday (${closed}).`, ` उस दिन छुट्टी थी (${closed})।`) : '';
    return head(a, `no ${lesson}homework${room}${by} is ${q.due ? 'due' : 'recorded'}.`, `${room}${by}${lesson}कोई होमवर्क ${q.due ? 'जमा होना नहीं है' : 'दर्ज नहीं है'}।`) + why;
  }

  // Classes left without any: only meaningful for one school day, and not when one subject or teacher was asked for.
  let without = '';
  if (!isRange(a) && !q.due && !closed && !q.lesson && !a.person) {
    const rows = await Student.aggregate<{ _id: { class: string; section: string } }>([
      { $match: { schoolId: a.ctx.schoolId, isDeleted: false, admissionStatus: 'active' } }, { $group: { _id: { class: '$class', section: '$section' } } },
    ]);
    const key = (c: { class: string; section: string }) => `${c.class}|${c.section}`.toLowerCase();
    const has = new Set(posts.flatMap((p) => p.classes.map(key)));
    const none = posts.some((p) => !p.classes.length) ? [] : rows.map((r) => r._id).filter((c) => inScope(c) && !has.has(key(c))).map((c) => `${c.class}-${c.section}`).sort(byClass);
    if (none.length) without = say(a, `No homework for ${none.length} class${none.length === 1 ? '' : 'es'}: ${none.join(', ')}.`, `${none.length === 1 ? 'इस कक्षा' : `इन ${none.length} कक्षाओं`} में होमवर्क नहीं मिला: ${none.join(', ')}।`);
    if (q.ask === 'missing') return without ? `${head(a, '', '')}${without}`.replace(/:\s+/, ': ') : head(a, `every class${room} got homework.`, `${room}सभी कक्षाओं को होमवर्क मिला।`);
  }
  if (q.ask === 'missing' && closed) {
    return head(a, `it was a holiday (${closed}), so classes without homework are not counted.`, `छुट्टी थी (${closed}), इसलिए बिना होमवर्क वाली कक्षाएँ नहीं गिनी गईं।`);
  }
  posts.sort((x, y) => byClass(`${x.classes[0]?.class ?? ''}${x.classes[0]?.section ?? ''}`, `${y.classes[0]?.class ?? ''}${y.classes[0]?.section ?? ''}`));
  const title = head(a, `${posts.length} ${lesson}homework post${s(posts.length)}${room}${by}${q.due ? ' due' : ''}`, `${room}${by}${lesson}${posts.length} होमवर्क ${q.due ? (posts.length === 1 ? 'जमा होना है' : 'जमा होने हैं') : posts.length === 1 ? 'दिया गया' : 'दिए गए'}`);
  if (q.ask === 'count') return `${title}${say(a, '.', '।')}${without ? `\n${without}` : ''}`;
  const lines = posts.map((p) => {
    const rooms = p.classes.length ? p.classes.map((c) => `${c.class}-${c.section}`).join(', ') : say(a, 'whole school', 'पूरा स्कूल');
    const last = p.dueDate && !q.due ? say(a, `, due ${short(a, p.dueDate)}`, `, जमा ${short(a, p.dueDate)}`) : '';
    return `${rooms}${p.subject ? ` ${p.subject}` : ''}: ${p.title} — ${p.createdByName}${last}${on(a, q.due ? p.dueDate ?? a.from : dayOf(p.createdAt))}`;
  });
  return `${withList(a, `${title}:`, lines)}${without ? `\n${without}` : ''}`;
}

interface Born { fullName: string; dateOfBirth?: Date; class?: string; section?: string; employeeId?: string }

async function birthdays(a: Ask): Promise<string> {
  const base = { schoolId: a.ctx.schoolId, isDeleted: false };
  const [students, teachers, employees] = await Promise.all([
    Student.find({ ...base, admissionStatus: 'active' }).select('fullName class section dateOfBirth').lean<Born[]>(),
    Teacher.find(base).select('fullName employeeId dateOfBirth').lean<Born[]>(),
    Employee.find(base).select('fullName employeeId dateOfBirth').lean<Born[]>(),
  ]);
  // The same person can be in both staff lists.
  const staff = new Map<string, Born>();
  for (const p of [...teachers, ...employees]) if (p.dateOfBirth || !staff.has(p.employeeId ?? p.fullName)) staff.set(p.employeeId ?? p.fullName, p);

  const { className, section } = a.q;
  const variants = className ? classNameVariants(className) : null;
  const pupils = variants ? students.filter((p) => variants.includes(p.class ?? '') && (!section || p.section === section)) : students;
  const everyone = [...(variants ? [] : [...staff.values()].map((p) => ({ ...p, label: `${p.fullName} (${say(a, 'staff', 'स्टाफ')})` }))),
    ...pupils.map((p) => ({ ...p, label: `${p.fullName} (${p.class}-${p.section})` }))];
  // Dates of birth are stored as plain dates.
  const md = (p: Born) => (p.dateOfBirth ? new Date(p.dateOfBirth).toISOString().slice(5, 10) : null);

  if (a.person) {
    const named = everyone.filter((p) => p.fullName.toLowerCase().includes(a.person!.toLowerCase()));
    if (named.length) {
      return named.slice(0, 5).map((p) => (p.dateOfBirth
        ? `${p.label}: ${new Date(p.dateOfBirth).toLocaleDateString(a.hindi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`
        : `${p.label}: ${say(a, 'date of birth not recorded', 'जन्मतिथि दर्ज नहीं है')}`)).join('\n');
    }
  }

  const order = new Map<string, string>();
  for (let d = a.from, i = 0; d <= a.to && i < 366; d = shiftDays(d, 1), i++) order.set(d.slice(5), d);
  const hits = everyone.filter((p) => order.has(md(p) ?? '')).sort((x, y) => order.get(md(x)!)!.localeCompare(order.get(md(y)!)!));
  const where = className ? say(a, ` in class ${className}${section ?? ''}`, `कक्षा ${className}${section ?? ''} में `) : '';
  const unknown = everyone.filter((p) => !p.dateOfBirth).length;
  // "Nobody" is only as good as the dates of birth on file.
  const gap = unknown ? say(a, ` (Date of birth is missing for ${unknown} of ${everyone.length} people.)`, ` (${everyone.length} में से ${unknown} लोगों की जन्मतिथि दर्ज नहीं है।)`) : '';
  if (!hits.length) return head(a, `no birthdays${where}.`, `${where}किसी का जन्मदिन नहीं है।`) + gap;
  const title = head(a, `${hits.length} birthday${s(hits.length)}${where}`, `${where}${hits.length === 1 ? '1 जन्मदिन' : `${hits.length} लोगों का जन्मदिन`}`);
  if (a.q.ask === 'count') return `${title}${say(a, '.', '।')}`;
  return withList(a, `${title}:`, hits.map((p) => `${p.label}${on(a, order.get(md(p)!)!)}`));
}

async function enquiries(a: Ask): Promise<string> {
  const rows = await Enquiry.find({
    schoolId: a.ctx.schoolId, isDeleted: false, createdAt: between(a), ...(a.q.className ? { interestedClass: { $in: classNameVariants(a.q.className) } } : {}),
  }).sort({ createdAt: 1 }).limit(MAX_ROWS).select('studentName parentName interestedClass source createdAt').lean<{ studentName: string; parentName: string; interestedClass: string; source: string; createdAt: Date }[]>();
  const room = a.q.className ? say(a, ` for class ${a.q.className}`, `कक्षा ${a.q.className} के लिए `) : '';
  if (!rows.length) return head(a, `no new admission enquiries${room}.`, `${room}कोई नई प्रवेश पूछताछ नहीं आई।`);
  const title = head(a, `${rows.length} new admission enquir${rows.length === 1 ? 'y' : 'ies'}${room}`, `${room}${rows.length} नई प्रवेश पूछताछ आई`);
  if (a.q.ask === 'count') return `${title} (${tally(rows.map((r) => r.source)).map(([k, n]) => `${value(a, k)} ${n}`).join(', ')})${say(a, '.', '।')}`;
  return withList(a, `${title}:`, rows.map((r) => `${r.studentName}, ${say(a, 'class', 'कक्षा')} ${r.interestedClass} — ${r.parentName}${r.source ? `, ${value(a, r.source)}` : ''}${on(a, dayOf(r.createdAt))}`));
}

async function leave(a: Ask): Promise<string> {
  const rows = await LeaveRequest.find({
    schoolId: a.ctx.schoolId, status: 'approved', dateFrom: { $lte: a.to }, dateTo: { $gte: a.from }, ...(a.person ? { teacherName: new RegExp(escapeRegex(a.person), 'i') } : {}),
  }).sort({ dateFrom: 1 }).limit(MAX_ROWS).select('teacherName leaveType dateFrom dateTo reason').lean<{ teacherName: string; leaveType: string; dateFrom: string; dateTo: string; reason?: string }[]>();
  if (!rows.length) return a.person ? head(a, `${a.person} has no approved leave.`, `${a.person} की कोई स्वीकृत छुट्टी नहीं है।`) : head(a, 'nobody on approved leave.', 'कोई शिक्षक स्वीकृत छुट्टी पर नहीं।');
  const people = new Set(rows.map((r) => r.teacherName)).size;
  const title = head(a, `${people} teacher${s(people)} on approved leave`, `${people} शिक्षक स्वीकृत छुट्टी पर`);
  if (a.q.ask === 'count') return `${title}${say(a, '.', '।')}`;
  return withList(a, `${title}:`, rows.map((r) => {
    const days = r.dateFrom === r.dateTo ? (isRange(a) ? `, ${short(a, r.dateFrom)}` : '') : say(a, `, ${short(a, r.dateFrom)} to ${short(a, r.dateTo)}`, `, ${short(a, r.dateFrom)} से ${short(a, r.dateTo)}`);
    return `${r.teacherName} — ${r.leaveType === 'half_day' ? say(a, 'half day', 'आधा दिन') : say(a, 'full day', 'पूरा दिन')}${days}${r.reason ? ` (${r.reason})` : ''}`;
  }));
}

async function events(a: Ask): Promise<string> {
  const rows = await SchoolEvent.find({
    schoolId: a.ctx.schoolId, isDeleted: false,
    // Older holidays were saved as drafts and still close the school.
    $or: [{ status: { $in: ['scheduled', 'published', 'completed'] } }, { eventType: 'holiday', status: 'draft' }],
    startDate: { $lte: new Date(`${a.to}T23:59:59.999Z`) }, endDate: { $gte: new Date(`${a.from}T00:00:00.000Z`) },
    ...(a.q.ask === 'holiday' ? { eventType: 'holiday' } : {}),
  }).sort({ startDate: 1 }).limit(MAX_ROWS).select('title eventType startDate endDate startTime location').lean<{ title: string; eventType: string; startDate: Date; endDate: Date; startTime?: string; location?: string }[]>();
  if (a.q.ask === 'holiday' && !isRange(a)) {
    const closed = await closedFor(a, a.from);
    return closed ? head(a, `yes, ${a.from < a.today ? 'it was' : 'it is'} a holiday — ${closed}.`, `हाँ, छुट्टी ${a.from < a.today ? 'थी' : 'है'} — ${closed}।`)
      : head(a, `no holiday on the calendar; ${a.from < a.today ? 'it was' : 'it is'} a school day.`, `कैलेंडर में छुट्टी नहीं ${a.from < a.today ? 'थी, स्कूल का दिन था' : 'है, स्कूल का दिन है'}।`);
  }
  const holidayOnly = a.q.ask === 'holiday';
  if (!rows.length) {
    const closed = !isRange(a) ? await closedFor(a, a.from) : null;
    return head(a, holidayOnly ? 'no holidays on the calendar.' : 'no events on the calendar.', holidayOnly ? 'कैलेंडर में कोई छुट्टी नहीं है।' : 'कैलेंडर में कोई कार्यक्रम नहीं है।') + (closed ? say(a, ` It is a holiday (${closed}).`, ` छुट्टी है (${closed})।`) : '');
  }
  const title = head(a, holidayOnly ? `${rows.length} holiday${s(rows.length)}` : `${rows.length} event${s(rows.length)}`, holidayOnly ? `${rows.length} छुट्टी` : `${rows.length} कार्यक्रम`);
  if (a.q.ask === 'count') return `${title}${say(a, '.', '।')}`;
  const plain = (d: Date) => new Date(d).toISOString().slice(0, 10);
  return withList(a, `${title}:`, rows.map((e) => {
    const [x, y] = [plain(e.startDate), plain(e.endDate)];
    const when = x !== y ? `, ${short(a, x)} – ${short(a, y)}` : isRange(a) ? `, ${short(a, x)}` : '';
    return `${e.title}${e.eventType === 'holiday' && !holidayOnly ? ` (${say(a, 'holiday', 'छुट्टी')})` : ''}${when}${e.startTime ? `, ${e.startTime}` : ''}${e.location ? `, ${e.location}` : ''}`;
  }));
}

async function expenses(a: Ask): Promise<string> {
  const rows = await ExpenseRecord.find({ schoolId: a.ctx.schoolId, isDeleted: false, date: between(a) }).sort({ amount: -1 }).limit(MAX_ROWS)
    .select('title category amount date status').lean<{ title: string; category: string; amount: number; date: Date; status: string }[]>();
  if (!rows.length) return head(a, 'no expenses are recorded.', 'कोई खर्च दर्ज नहीं है।');
  const pending = rows.filter((r) => r.status === 'pending').reduce((n, r) => n + r.amount, 0);
  const title = head(a, `${rupees(rows.reduce((n, r) => n + r.amount, 0))} spent in ${rows.length} entr${rows.length === 1 ? 'y' : 'ies'}`, `कुल ${rupees(rows.reduce((n, r) => n + r.amount, 0))} खर्च, ${rows.length} एंट्री`)
    + (pending ? say(a, ` (${rupees(pending)} not yet approved)`, ` (${rupees(pending)} की स्वीकृति बाकी)`) : '');
  // A month is easier to take in by category.
  if (isRange(a) && rows.length > 10 && a.q.ask !== 'names') {
    const sums = new Map<string, number>();
    for (const r of rows) sums.set(r.category, (sums.get(r.category) ?? 0) + r.amount);
    return withList(a, `${title}:`, [...sums].sort((x, y) => y[1] - x[1]).map(([c, n]) => `${value(a, c)}: ${rupees(n)}`));
  }
  return withList(a, `${title}:`, rows.map((r) => `${r.title}: ${rupees(r.amount)}, ${value(a, r.category)}${on(a, dayOf(r.date))}`));
}

async function plan(a: Ask): Promise<string> {
  const range = between(a);
  const plans = await AcademicPlan.find({ schoolId: a.ctx.schoolId, days: { $elemMatch: { date: range } }, ...(a.q.className ? { class: { $in: classNameVariants(a.q.className) } } : {}), ...(a.q.section ? { section: a.q.section } : {}), ...(a.q.lesson ? { subject: subjectPattern(a.q.lesson) } : {}) })
    .select('teacherId class section subject days.date days.blockType days.status').lean<{ teacherId: string; class: string; section?: string; subject: string; days: { date: Date; blockType: string; status: string }[] }[]>();
  const names = await planTeacherNames(a.ctx.schoolId, plans.map((p) => p.teacherId));
  const per = new Map<string, { due: number; done: number; open: Set<string> }>();
  for (const p of plans) {
    for (const d of p.days) {
      if (d.blockType !== 'teach' || d.date < range.$gte || d.date > range.$lte) continue;
      const who = names.get(p.teacherId) ?? say(a, 'Unassigned', 'शिक्षक तय नहीं');
      const row = per.get(who) ?? { due: 0, done: 0, open: new Set<string>() };
      row.due += 1;
      if (d.status === 'completed') row.done += 1; else row.open.add(`${p.class}${p.section ?? ''} ${p.subject}`);
      per.set(who, row);
    }
  }
  const lesson = a.q.lesson ? `${a.q.lesson} ` : '';
  if (!per.size) return head(a, `no ${lesson}lessons were planned.`, `${lesson}का कोई पाठ योजना में नहीं था।`.replace(/^का /, ''));
  const rows = [...per].map(([who, r]) => ({ who, ...r }));
  const total = rows.reduce((n, r) => n + r.due, 0);
  const done = rows.reduce((n, r) => n + r.done, 0);
  const open = rows.filter((r) => r.done < r.due).sort((x, y) => (y.due - y.done) - (x.due - x.done));
  const title = head(a, `${done} of ${total} planned ${lesson}lessons ticked`, `${lesson ? `${lesson}के ` : ''}${total} में से ${done} पाठ टिक हुए`);
  if (!open.length) return `${title}${say(a, '. Every teacher has ticked theirs.', '। सभी शिक्षकों ने टिक कर दिया।')}`;
  const left = say(a, `${open.length} teacher${s(open.length)} left some unticked`, `${open.length} ${open.length === 1 ? 'शिक्षक' : 'शिक्षकों'} के टिक बाकी हैं`);
  if (a.q.ask === 'count') return `${title}${say(a, '; ', '; ')}${left}${say(a, '.', '।')}`;
  return withList(a, `${title}${say(a, '.', '।')} ${left}:`, open.map((r) => `${r.who} — ${r.due - r.done} (${[...r.open].join(', ')})`));
}

async function onRecord(ctx: AuthContext, name: string): Promise<boolean> {
  const query = { schoolId: ctx.schoolId, isDeleted: false, $and: name.split(/\s+/).filter(Boolean).map((w) => ({ fullName: new RegExp(escapeRegex(w), 'i') })) };
  return !!(await Teacher.exists(query)) || !!(await Student.exists(query));
}

const ANSWERS: Record<RecordSubject, (a: Ask) => Promise<string>> = { visitors, homework, birthdays, enquiries, leave, events, expenses, plan };
/** These can hold entries for days still to come; the rest are only written once a day happens. */
const HAS_FUTURE = new Set<RecordSubject>(['visitors', 'homework', 'birthdays', 'leave', 'events']);

export async function answerRecordQuestion(ctx: AuthContext, q: RecordQuestion, hindi: boolean): Promise<string> {
  const today = attendanceRepository.todayString();
  const { from, to } = dates(q);
  const span = spanName(q, today, hindi);
  if (from > today && !HAS_FUTURE.has(q.subject)) {
    return hindi ? `${span} अभी आया नहीं है, इसलिए उसका कोई रिकॉर्ड नहीं है। आख़िरी दिन ${dayName(today, today, true)} तक का पूछ सकते हैं।`
      : `${cap(span)} hasn't happened yet, so nothing is recorded for it. You can ask for any day up to ${dayName(today, today, false)}.`;
  }
  // Only a name the school really has narrows the answer.
  const names = q.people.length ? await resolveNames(ctx.schoolId, q.people).catch(() => null) : null;
  const typed = names?.teacherName ?? names?.studentName ?? null;
  const person = typed && await onRecord(ctx, typed) ? typed : null;
  const unknown = typed && !person && (q.people.some((p) => p.honorific) || (q.subject === 'birthdays' && q.assumedToday));
  if (unknown) {
    return hindi ? `"${typed}" नाम का कोई छात्र या शिक्षक नहीं मिला। वर्तनी जाँचें या पूरा नाम बताएँ।` : `No student or teacher called "${typed}". Check the spelling, or give the full name.`;
  }
  return ANSWERS[q.subject]({ ctx, q, hindi, today, from, to, span, person });
}
