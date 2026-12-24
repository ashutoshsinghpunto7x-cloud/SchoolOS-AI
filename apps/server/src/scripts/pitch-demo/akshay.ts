/**
 * Adds "Akshay Sharma" to class 6A of the pitch demo school with a complete record —
 * attendance, fees paid to date, marks and a term report card — so the assistant's
 * scripted questions about him always have an answer.
 *
 * His marks and report card are copied from a classmate (same exams and subjects).
 * Idempotent; direct inserts only, so no receipts or messages are sent.
 */
import { randomBytes } from 'crypto';
import { Types } from 'mongoose';
import { Student } from '../../features/students/student.model';
import { Attendance } from '../../features/attendance/attendance.model';
import { FeeRecord } from '../../features/fees/fee.model';
import { FeePayment } from '../../features/fees/fee.payment.model';
import { Marks } from '../../features/marks/marks.model';
import { TermReportCard } from '../../features/term-report-cards/term-report-card.model';
import { User } from '../../features/users/user.model';
import { SCHOOL_ID, SEEDER, utc, log } from './common';

const ADMISSION = 'FNIC-2025-0106';
const CLASSMATE = 'FNIC-2025-0007';
const ABSENT_ON = ['2026-08-19', '2026-09-23', '2026-11-12', '2026-12-09'];
const LATE_ON = ['2026-10-07', '2026-12-15'];

type Row = Record<string, unknown> & { _id: unknown };
const copyFor = (r: Row, studentId: string): Row => ({ ...r, _id: new Types.ObjectId(), studentId });

export async function addAkshayToDemo(): Promise<void> {
  const mate = await Student.findOne({ schoolId: SCHOOL_ID, admissionNumber: CLASSMATE, isDeleted: false }).lean();
  if (!mate) throw new Error(`Demo classmate ${CLASSMATE} not found: run seed:pitch-demo first`);
  const mateId = String(mate._id);

  const roster = await Student.find({ schoolId: SCHOOL_ID, class: mate.class, section: mate.section, isDeleted: false, admissionNumber: { $ne: ADMISSION } }).select('rollNumber').lean();
  const nextRoll = String(Math.max(0, ...roster.map((s) => parseInt(s.rollNumber ?? '0', 10) || 0)) + 1);
  const student = await Student.findOneAndUpdate(
    { schoolId: SCHOOL_ID, admissionNumber: ADMISSION },
    {
      $set: {
        fullName: 'Akshay Sharma', class: mate.class, section: mate.section, gender: 'male', dateOfBirth: utc(2015, 6, 21),
        fatherName: 'Manoj Sharma', motherName: 'Pooja Sharma', parentPhone: '9000000106', address: '18, Indira Nagar, Lucknow',
        admissionStatus: 'active', admissionYear: 2025, tags: [], monthlyTuitionFee: 3200, isDeleted: false,
      },
      $setOnInsert: { rollNumber: nextRoll, createdBy: SEEDER },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const studentId = String(student._id);
  const mine = { schoolId: SCHOOL_ID, studentId };

  // Attendance: the same school days his classmate has, with a few absences.
  await Attendance.deleteMany(mine);
  const days = await Attendance.find({ schoolId: SCHOOL_ID, studentId: mateId, isDeleted: false }).lean<Row[]>();
  await Attendance.insertMany(days.map((r) => ({
    ...copyFor(r, studentId),
    status: ABSENT_ON.includes(String(r.date)) ? 'absent' : LATE_ON.includes(String(r.date)) ? 'late' : 'present',
  })));

  // Fees: every charge up to and including the current month is paid, each with its receipt.
  await FeePayment.deleteMany(mine);
  await FeeRecord.deleteMany(mine);
  const accountant = await User.findOne({ schoolId: SCHOOL_ID, role: 'accountant' }).select('firstName lastName').lean();
  const recordedByName = accountant ? `${accountant.firstName} ${accountant.lastName}` : SEEDER;
  const fees = (await FeeRecord.find({ schoolId: SCHOOL_ID, studentId: mateId, isDeleted: false }).lean<Row[]>()).map((r) => {
    const paid = Number(r.totalAmount) - Number(r.discountAmount ?? 0) - Number(r.waivedAmount ?? 0);
    return { ...copyFor(r, studentId), studentName: student.fullName, admissionNumber: ADMISSION, fineAmount: 0, paidAmount: paid, balance: 0, status: 'paid' } as unknown as Row & { dueDate: Date; paidAmount: number };
  });
  await FeeRecord.insertMany(fees);
  await FeePayment.insertMany(fees.map((r, i) => ({
    feeRecordId: String(r._id), studentId, schoolId: SCHOOL_ID, amount: r.paidAmount,
    paymentDate: new Date(Math.min(r.dueDate.getTime() - 3 * 86400000, Date.now())), paymentMode: i % 2 ? 'upi' : 'cash',
    recordedById: accountant ? String(accountant._id) : SEEDER, recordedByName,
    receiptNumber: `RCPT-AKSHAY-${100 + i}`, idempotencyKey: `demo-akshay-${i}`,
  })));

  await Marks.deleteMany(mine);
  const marks = await Marks.find({ schoolId: SCHOOL_ID, studentId: mateId, isDeleted: false }).lean<Row[]>();
  await Marks.insertMany(marks.map((r) => copyFor(r, studentId)));

  await TermReportCard.deleteMany(mine);
  const cards = await TermReportCard.find({ schoolId: SCHOOL_ID, studentId: mateId }).lean<Row[]>();
  await TermReportCard.insertMany(cards.map((r) => ({ ...copyFor(r, studentId), verificationToken: randomBytes(24).toString('hex') })));

  log(`  Akshay Sharma in ${mate.class}${mate.section} (roll ${student.rollNumber}): ${days.length} attendance days, ${fees.length} fees paid, ${marks.length} marks, ${cards.length} report card`);
}
