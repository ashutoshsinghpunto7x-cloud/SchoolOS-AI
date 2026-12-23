import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { employeeStatusForTeacher } from '../features/teachers/teacher-staff-status';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * One-time repair: teachers who kept the old 'applicant' default are working
 * staff, but their HR (Employee) record was made inactive from it, which
 * hides them from staff check-in, the presence board and the monthly
 * register. This sets those teachers to 'active' and their Employee record
 * to the matching status. Teachers marked resigned, retired, suspended or
 * inactive are left alone.
 *
 *   npx tsx src/scripts/activate-working-teachers.ts --school school_001          # dry run
 *   npx tsx src/scripts/activate-working-teachers.ts --school school_001 --apply  # writes
 *
 * Every changed record gets updatedBy 'activate-working-teachers', so the
 * change can be found (and undone) by query.
 */
const TAG = 'activate-working-teachers';

async function main() {
  const args = process.argv.slice(2);
  const schoolId = args[args.indexOf('--school') + 1];
  const apply = args.includes('--apply');
  if (!args.includes('--school') || !schoolId) { console.error('Pass --school <schoolId>'); process.exit(1); }
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('MONGODB_URI not set'); process.exit(1); }

  await mongoose.connect(uri, { autoIndex: false });
  const db = mongoose.connection.db!;

  const teachers = await db.collection('teachers')
    .find({ schoolId, isDeleted: false }, { projection: { _id: 1, fullName: 1, employmentStatus: 1 } }).toArray();
  const applicants = teachers.filter((t) => t.employmentStatus === 'applicant');
  const teacherIds = teachers.map((t) => String(t._id));
  const employees = await db.collection('employees')
    .find({ schoolId, isDeleted: false, teacherId: { $in: teacherIds } }, { projection: { _id: 1, teacherId: 1, status: 1, fullName: 1 } }).toArray();
  const statusByTeacher = new Map(teachers.map((t) => [String(t._id), employeeStatusForTeacher(t.employmentStatus === 'applicant' ? 'active' : t.employmentStatus)]));
  const employeeFixes = employees.filter((e) => statusByTeacher.get(String(e.teacherId)) !== e.status);

  console.log(`School ${schoolId}: ${teachers.length} teachers, ${applicants.length} still 'applicant'.`);
  console.log(`  Teachers to set 'active': ${applicants.length}`);
  console.log(`  HR records to change status: ${employeeFixes.length}`);
  for (const e of employeeFixes.slice(0, 50)) console.log(`    ${e.fullName}: ${e.status} -> ${statusByTeacher.get(String(e.teacherId))}`);
  const withoutHr = teacherIds.filter((id) => !employees.some((e) => String(e.teacherId) === id)).length;
  if (withoutHr) console.log(`  (${withoutHr} teacher(s) have no HR record; run backfill-teacher-employees.ts for them.)`);

  if (!apply) {
    console.log('\nDry run: nothing written. Re-run with --apply to make these changes.');
    await mongoose.disconnect();
    return;
  }

  const now = new Date();
  const t = await db.collection('teachers').updateMany(
    { schoolId, isDeleted: false, employmentStatus: 'applicant' },
    { $set: { employmentStatus: 'active', updatedBy: TAG, updatedAt: now } },
  );
  let changed = 0;
  for (const e of employeeFixes) {
    const r = await db.collection('employees').updateOne(
      { _id: e._id },
      { $set: { status: statusByTeacher.get(String(e.teacherId)), updatedBy: TAG, updatedAt: now } },
    );
    changed += r.modifiedCount;
  }
  console.log(`\nWrote: ${t.modifiedCount} teacher(s) set active, ${changed} HR record(s) updated.`);
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
