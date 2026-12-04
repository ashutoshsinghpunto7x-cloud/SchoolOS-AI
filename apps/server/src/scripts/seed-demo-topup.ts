/**
 * Demo top-up: keeps the DEMO_SCHOOL pitch tenant "alive" on the day it is run.
 * The pitch seed writes dates relative to the day it ran, so a week later every
 * "today" question comes back empty. This only ADDS what is missing (nothing is
 * wiped) and is safe to run again the same or a later day.
 *
 * Direct inserts only — no notifications, WhatsApp messages or emails are sent.
 *
 * Run: npx tsx src/scripts/seed-demo-topup.ts   (from apps/server)
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns';

dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import { Student } from '../features/students/student.model';
import { Teacher } from '../features/teachers/teacher.model';
import { Employee } from '../features/employees/employee.model';
import { User } from '../features/users/user.model';
import { Attendance } from '../features/attendance/attendance.model';
import { StaffAttendanceRecord } from '../features/staff-attendance/staff-attendance.model';
import { LeaveRequest } from '../features/leave-requests/leave-request.model';
import { Visitor } from '../features/visitors/visitor.model';
import { Enquiry } from '../features/enquiries/enquiry.model';
import { Interview } from '../features/interviews/interview.model';
import { Candidate } from '../features/candidates/candidate.model';
import { FeeRecord } from '../features/fees/fee.model';
import { FeePayment } from '../features/fees/fee.payment.model';
import { ExpenseRecord } from '../features/expenses/expense.model';
import { SchoolPost } from '../features/school-posts/school-post.model';

const S = 'DEMO_SCHOOL'; // never parameterise: this script must not be able to touch a real school
const SEEDER = 'demo top-up';

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const isSunday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0;
/** An IST wall-clock time on a date. */
const ist = (d: string, hhmm: string) => new Date(`${d}T${hhmm}:00+05:30`);
/** Stable pseudo-random in [0,1) from a string, so a re-run gives the same picture. */
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; };
const log = (label: string, n: number) => console.log(`  ${label.padEnd(34)} +${n}`);

async function fillAttendance(days: string[]): Promise<void> {
  const students = await Student.find({ schoolId: S, isDeleted: false }).select('class section').lean();
  const have = new Set((await Attendance.find({ schoolId: S, date: { $in: days } }).select('studentId date').lean()).map((r) => `${r.studentId}|${r.date}`));
  // Whoever marked a class before keeps marking it.
  const markers = await Attendance.aggregate<{ _id: { c: string; s: string }; id: string; name: string }>([
    { $match: { schoolId: S } }, { $sort: { date: -1 } }, { $limit: 600 },
    { $group: { _id: { c: '$class', s: '$section' }, id: { $first: '$markedById' }, name: { $first: '$markedByName' } } },
  ]);
  const marker = new Map(markers.map((m) => [`${m._id.c}${m._id.s}`, m]));
  const rows: Record<string, unknown>[] = [];
  for (const date of days) {
    for (const s of students) {
      if (have.has(`${s._id}|${date}`)) continue;
      const m = marker.get(`${s.class}${s.section}`);
      if (!m) continue;
      const r = hash(`${s._id}${date}`);
      rows.push({
        studentId: String(s._id), schoolId: S, class: s.class, section: s.section, date,
        status: r < 0.07 ? 'absent' : r < 0.1 ? 'late' : 'present',
        markedById: m.id, markedByName: m.name, markedAt: ist(date, '09:05'),
      });
    }
  }
  if (rows.length) await Attendance.insertMany(rows, { ordered: false });
  log('student attendance rows', rows.length);
}

async function fillStaffAttendance(days: string[]): Promise<void> {
  const employees = await Employee.find({ schoolId: S, isDeleted: false }).select('employeeId fullName').lean<{ _id: unknown; employeeId: string; fullName: string }[]>();
  const have = new Set((await StaffAttendanceRecord.find({ schoolId: S, date: { $in: days } }).select('employeeId date').lean()).map((r) => `${r.employeeId}|${r.date}`));
  const leaves = await LeaveRequest.find({ schoolId: S, status: 'approved' }).select('teacherName dateFrom dateTo').lean();
  const rows: Record<string, unknown>[] = [];
  for (const date of days) {
    for (const e of employees) {
      if (have.has(`${e.employeeId}|${date}`)) continue;
      if (leaves.some((l) => l.teacherName === e.fullName && l.dateFrom <= date && l.dateTo >= date)) continue;
      const r = hash(`${e.employeeId}${date}`);
      const base = { employeeId: e.employeeId, employeeObjectId: String(e._id), schoolId: S, date };
      // Today always has one late arrival and one absentee so those questions have an answer.
      const status = date === today && e.employeeId === 'FNIC-EMP-003' ? 'late'
        : date === today && e.employeeId === 'FNIC-EMP-005' ? 'absent'
        : r < 0.04 ? 'absent' : r < 0.09 ? 'late' : 'present';
      if (status === 'absent') { rows.push({ ...base, status }); continue; }
      const checkIn = ist(date, status === 'late' ? '08:52' : `08:${String(5 + Math.floor(r * 24)).padStart(2, '0')}`);
      const out = date === today ? null : ist(date, '15:40');
      rows.push({
        ...base, status, checkIn: { time: checkIn, recordedBy: 'Front desk scanner', device: 'Gate-1' },
        ...(out ? { checkOut: { time: out, recordedBy: 'Front desk scanner', device: 'Gate-1' }, workingMinutes: Math.round((out.getTime() - checkIn.getTime()) / 60000) } : {}),
      });
    }
  }
  if (rows.length) await StaffAttendanceRecord.insertMany(rows, { ordered: false });
  log('staff attendance rows', rows.length);
}

async function fillPendingLeaves(): Promise<void> {
  if (await LeaveRequest.countDocuments({ schoolId: S, status: 'pending' })) return log('pending leave requests', 0);
  const rows: Record<string, unknown>[] = [];
  for (const [name, from, to, reason] of [['Rahul Verma', 4, 5, 'Family function out of town'], ['Priya Nair', 8, 8, 'Medical appointment']] as const) {
    const teacher = await Teacher.findOne({ schoolId: S, fullName: name }).select('_id').lean();
    const user = await User.findOne({ schoolId: S, role: 'teacher', firstName: name.split(' ')[0] }).select('_id').lean();
    if (!teacher || !user) continue;
    rows.push({ schoolId: S, teacherId: String(teacher._id), teacherName: name, requestedByUserId: String(user._id), leaveType: 'full_day', dateFrom: addDays(today, from), dateTo: addDays(today, to), reason, status: 'pending' });
  }
  await LeaveRequest.insertMany(rows);
  log('pending leave requests', rows.length);
}

async function fillFrontOffice(): Promise<void> {
  const reception = await User.findOne({ schoolId: S, role: 'reception' }).select('firstName lastName').lean();
  if (!reception) return;
  const rec = `${reception.firstName} ${reception.lastName}`;

  let visitors = 0;
  if (!(await Visitor.countDocuments({ schoolId: S, checkInTime: { $gte: ist(today, '00:00') } }))) {
    const old = await Visitor.find({ schoolId: S }).limit(5).select('purpose').lean();
    const names = ['Sanjay Mishra', 'Rekha Yadav', 'Imran Ali', 'Geeta Tiwari', 'Pradeep Gupta'];
    const rows = names.map((name, i) => {
      const waiting = i < 2;
      const inAt = ist(today, `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${10 + i * 7}`);
      return {
        schoolId: S, name, contactNumber: `90000000${10 + i}`, purpose: old[i % old.length]?.purpose ?? 'meet_student', personToVisit: 'Mrs. Meera Kapoor (Principal)',
        status: waiting ? 'waiting' : 'completed', checkInTime: inAt, ...(waiting ? {} : { checkOutTime: new Date(inAt.getTime() + 25 * 60000) }),
        recordedById: String(reception._id), recordedByName: rec, createdAt: inAt, updatedAt: inAt,
      };
    });
    await Visitor.insertMany(rows, { timestamps: false } as object);
    visitors = rows.length;
  }
  log("today's visitors", visitors);

  let enquiries = 0;
  if (!(await Enquiry.countDocuments({ schoolId: S, createdAt: { $gte: ist(today, '00:00') } }))) {
    const at = ist(today, '10:00');
    const rows = ([['Anvi Saxena', 'Rohit Saxena', '6', 'walk_in'], ['Kiaan Joshi', 'Meenu Joshi', '7', 'phone'], ['Zoya Khan', 'Faiz Khan', '6', 'website']] as const).map(([studentName, parentName, interestedClass, source], i) => ({
      schoolId: S, studentName, parentName, parentPhone: `90000001${10 + i}`, interestedClass, source, stage: 'new_enquiry', assignedCounsellor: rec,
      followUpDate: ist(addDays(today, 2), '11:00'), stageHistory: [{ stage: 'new_enquiry', changedAt: at, changedBy: rec }], createdBy: rec, createdAt: at, updatedAt: at,
    }));
    await Enquiry.insertMany(rows, { timestamps: false } as object);
    enquiries = rows.length;
  }
  log("today's enquiries", enquiries);

  let interviews = 0;
  if (!(await Interview.countDocuments({ schoolId: S, status: 'scheduled', scheduledAt: { $gte: ist(today, '00:00') } }))) {
    const principal = await User.findOne({ schoolId: S, role: 'principal' }).select('firstName lastName').lean();
    const cands = await Candidate.find({ schoolId: S, status: { $in: ['interview_scheduled', 'forwarded_to_principal'] } }).select('_id').limit(2).lean();
    const rows = cands.map((c, i) => ({
      schoolId: S, candidateId: String(c._id), round: 1, scheduledAt: ist(addDays(today, i * 3), '11:00'), mode: 'in_person', status: 'scheduled',
      interviewerIds: principal ? [String(principal._id)] : [], interviewerNames: principal ? [`${principal.firstName} ${principal.lastName}`] : [], createdBy: rec,
    }));
    if (rows.length) await Interview.insertMany(rows);
    interviews = rows.length;
  }
  log('upcoming interviews', interviews);
}

async function fillFinance(): Promise<void> {
  const accountant = await User.findOne({ schoolId: S, role: 'accountant' }).select('firstName lastName').lean();
  if (!accountant) return;
  const acc = `${accountant.firstName} ${accountant.lastName}`;
  const month = today.slice(0, 7);
  const day = Number(today.slice(8));

  let payments = 0;
  if (!(await FeePayment.countDocuments({ schoolId: S, isDeleted: false, paymentDate: { $gte: new Date(`${month}-01T00:00:00Z`) } }))) {
    const records = await FeeRecord.find({ schoolId: S, isDeleted: false, balance: { $gt: 0 } }).sort({ _id: 1 }).limit(14);
    for (const [i, r] of records.entries()) {
      const amount = i % 4 === 3 ? Math.round(r.balance / 2) : r.balance;
      const paidOn = new Date(`${month}-${String(Math.max(1, day - (i % 4))).padStart(2, '0')}T06:00:00Z`);
      await FeePayment.create({
        feeRecordId: String(r._id), studentId: r.studentId, schoolId: S, amount, paymentDate: paidOn, paymentMode: i % 2 ? 'upi' : 'cash',
        recordedById: String(accountant._id), recordedByName: acc, receiptNumber: `RCPT-${month}-T${100 + i}`, idempotencyKey: `demo-topup-${month}-${i}`,
      });
      r.paidAmount += amount;
      r.balance -= amount;
      r.status = r.balance > 0 ? 'partially_paid' : 'paid';
      await r.save();
      payments++;
    }
  }
  log('fee payments this month', payments);

  let expenses = 0;
  if (!(await ExpenseRecord.countDocuments({ schoolId: S, isDeleted: false, date: { $gte: new Date(`${month}-01T00:00:00Z`) } }))) {
    const rows = ([['Internet and phone bill', 'utilities', 4200], ['Classroom stationery', 'supplies', 3150], ['Bus diesel', 'transport', 11800], ['Washroom repair', 'maintenance', 5400]] as const)
      .map(([title, wanted, amount]) => {
        const allowed = ((ExpenseRecord.schema.path('category') as unknown as { enumValues: string[] }).enumValues);
        return { schoolId: S, title, category: allowed.includes(wanted) ? wanted : 'other', amount, date: new Date(`${today}T00:00:00Z`), status: 'approved', paymentMode: 'cash', createdBy: acc };
      });
    await ExpenseRecord.insertMany(rows);
    expenses = rows.length;
  }
  log('expenses this month', expenses);
}

async function fillSchoolLife(): Promise<void> {
  let posts = 0;
  if (!(await SchoolPost.countDocuments({ schoolId: S, kind: 'homework', createdAt: { $gte: ist(today, '00:00') } }))) {
    const rows: Record<string, unknown>[] = [];
    for (const [first, cls, section, subject, title] of [
      ['Anjali', '6', 'A', 'Maths', 'Fractions — exercise 7.2'], ['Rahul', '7', 'A', 'Science', 'Draw and label the digestive system'], ['Priya', '8', 'A', 'English', 'Write a paragraph on your winter plans'],
    ] as const) {
      const u = await User.findOne({ schoolId: S, role: 'teacher', firstName: first }).select('firstName lastName').lean();
      if (!u) continue;
      const at = ist(today, '14:00');
      rows.push({ schoolId: S, kind: 'homework', title, classes: [{ class: cls, section }], subject, dueDate: addDays(today, 2), createdBy: String(u._id), createdByName: `${u.firstName} ${u.lastName}`, createdByRole: 'teacher', createdAt: at, updatedAt: at });
    }
    await SchoolPost.insertMany(rows, { timestamps: false } as object);
    posts = rows.length;
  }
  log("today's homework", posts);

  const [, m, d] = today.split('-').map(Number);
  const has = await Student.aggregate([{ $match: { schoolId: S, isDeleted: false, $expr: { $and: [{ $eq: [{ $month: '$dateOfBirth' }, m] }, { $eq: [{ $dayOfMonth: '$dateOfBirth' }, d] }] } } }, { $limit: 1 }]);
  let birthdays = 0;
  if (!has.length) {
    const s = await Student.findOne({ schoolId: S, isDeleted: false, class: '6', section: 'B', dateOfBirth: { $exists: true } }).select('dateOfBirth').lean();
    if (s?.dateOfBirth) {
      await Student.updateOne({ _id: s._id, schoolId: S }, { dateOfBirth: new Date(Date.UTC(s.dateOfBirth.getUTCFullYear(), m - 1, d)) });
      birthdays = 1;
    }
  }
  log('student birthday today', birthdays);
}

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI not set');
  await mongoose.connect(uri);

  const last = await Attendance.aggregate<{ _id: string }>([
    { $match: { schoolId: S } }, { $group: { _id: '$date', n: { $sum: 1 } } }, { $match: { n: { $gte: 90 } } }, { $sort: { _id: -1 } }, { $limit: 1 },
  ]);
  // From the last fully marked day to today, at most three weeks back.
  let d = last[0] ? addDays(last[0]._id, 1) : addDays(today, -7);
  if (d < addDays(today, -21)) d = addDays(today, -21);
  const days: string[] = [];
  for (; d <= today; d = addDays(d, 1)) if (!isSunday(d)) days.push(d);

  console.log(`Demo top-up for ${S}, today ${today} (IST), attendance days: ${days.join(', ') || 'none missing'}`);
  if (days.length) { await fillAttendance(days); await fillStaffAttendance(days); }
  await fillPendingLeaves();
  await fillFrontOffice();
  await fillFinance();
  await fillSchoolLife();
  console.log(`Done (${SEEDER}).`);
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
