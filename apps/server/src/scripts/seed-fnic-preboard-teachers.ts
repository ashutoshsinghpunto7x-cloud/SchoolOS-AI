/**
 * Seeds two REAL-school (FNIC, school_001) teacher logins for pre-board testing — NOT demo data:
 *   - a Class XII teacher teaching every subject that has UP Board papers in the shared library
 *   - a Class X teacher (no Class 10 board papers exist in the library yet)
 * Each gets User + Teacher + a draft-free published timetable (so Question Bank access works),
 * a class-teacher assignment, and the Class XII teacher's subjects are synced from the shared
 * BoardPaper library into the school's own Question Bank.
 *
 * Idempotent: re-running updates the logins/password and only adds missing questions.
 *
 * Run: npx ts-node src/scripts/seed-fnic-preboard-teachers.ts
 */
import dns from 'dns';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import path from 'path';

import { User } from '../features/users/user.model';
import { Teacher } from '../features/teachers/teacher.model';
import { ClassTeacherAssignment } from '../features/classes/class-teacher.model';
import { PeriodSlot } from '../features/timetable/timetable.period.model';
import { Timetable } from '../features/timetable/timetable.model';
import { boardLibraryService } from '../features/question-bank/board-library.service';

dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const SCHOOL_ID = 'school_001';
const PASSWORD = 'PreBoard@2026';
const ACADEMIC_YEAR = '2026-27';

const PLANS = [
  {
    email: 'class12.preboard@fnic.com', firstName: 'Class12', lastName: 'PreBoard', empId: 'PREBOARD-XII-001',
    phone: '9000000012', cls: 'XII', section: 'A',
    subjects: ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'English', 'Hindi', 'Economics', 'Sociology',
      'Political Science', 'Drawing', 'Business Organization', 'Book Keeping and Accountancy'],
    sync: true,
  },
  {
    email: 'class10.preboard@fnic.com', firstName: 'Class10', lastName: 'PreBoard', empId: 'PREBOARD-X-001',
    phone: '9000000010', cls: 'X', section: 'A',
    subjects: ['Mathematics', 'Science', 'English', 'Hindi', 'Social Science'],
    sync: false,
  },
];

async function main() {
  await mongoose.connect(process.env.MONGODB_URI as string);
  const hash = await bcrypt.hash(PASSWORD, 12);

  const slots = await PeriodSlot.find({ schoolId: SCHOOL_ID, isDeleted: false, isBreak: false }).sort({ startTime: 1 }).lean();
  if (slots.length < 2) throw new Error('Need at least 2 period slots');

  for (const p of PLANS) {
    const fullName = `${p.firstName} ${p.lastName}`;
    const user = await User.findOneAndUpdate(
      { email: p.email },
      { firstName: p.firstName, lastName: p.lastName, email: p.email, passwordHash: hash, role: 'teacher', schoolId: SCHOOL_ID, status: 'active' },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    let teacher = await Teacher.findOne({ schoolId: SCHOOL_ID, email: p.email });
    if (!teacher) {
      teacher = await Teacher.create({
        fullName, gender: 'other', employeeId: p.empId, phone: p.phone, email: p.email, department: 'Pre-Board Testing',
        subjects: p.subjects, assignedClasses: [`${p.cls}${p.section}`], employmentStatus: 'active',
        schoolId: SCHOOL_ID, createdBy: 'seed-fnic-preboard-teachers',
      });
    }
    const teacherId = String(teacher._id);

    const existingCta = await ClassTeacherAssignment.findOne({ schoolId: SCHOOL_ID, class: p.cls, section: p.section });
    if (!existingCta) {
      await ClassTeacherAssignment.create({ schoolId: SCHOOL_ID, class: p.cls, section: p.section, teacherId, teacherName: fullName, updatedBy: 'seed' });
    }

    // Fill the grid: subject i -> day (i % 6)+1, slot (floor(i/6)) — one period each, no collisions.
    const entries = p.subjects.map((subjectName, i) => ({
      dayOfWeek: (i % 6) + 1, slotId: String(slots[Math.floor(i / 6) % slots.length]._id), subjectName, teacherId, teacherName: fullName,
    }));
    const tt = await Timetable.findOne({ schoolId: SCHOOL_ID, class: p.cls, section: p.section, isDeleted: false });
    if (!tt) {
      await Timetable.create({ schoolId: SCHOOL_ID, class: p.cls, section: p.section, academicYear: ACADEMIC_YEAR, status: 'published', entries, createdBy: 'seed-fnic-preboard-teachers' });
    } else if (tt.entries.length === 0 || tt.entries.every((e) => e.teacherId === teacherId)) {
      tt.entries = entries as never; tt.status = 'published'; await tt.save();
    } else {
      console.log(`! ${p.cls}-${p.section} timetable already has other teachers' periods — left untouched`);
    }
    console.log(`✓ ${p.email} ready (${p.cls}-${p.section})`);

    if (p.sync) {
      const ctx = { userId: String(user._id), schoolId: SCHOOL_ID, displayName: fullName, role: 'teacher' };
      for (const subject of p.subjects) {
        try {
          const r = await boardLibraryService.syncToSchool({ class: p.cls, subject }, ctx);
          console.log(`  ${subject}: ${r.papers} papers, +${r.questionsAdded} questions`);
        } catch (e) { console.log(`  ${subject}: ${(e as Error).message}`); }
      }
    }
  }
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
