import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { FeeRecord } from '../features/fees/fee.model';
import { planDueClosure, applyDueClosure, type DueLike } from '../features/fees/removed-student-dues';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * One-time cleanup: closes the open fee dues of students who were already
 * deleted before student deletion started doing it (the roster-replacement
 * scripts deleted ~970 students and left their fees outstanding).
 *
 *   npx tsx src/scripts/close-removed-student-dues.ts --school school_001          # dry run: shows what would change
 *   npx tsx src/scripts/close-removed-student-dues.ts --school school_001 --apply  # writes
 *
 * Tagged closedReason 'student_removed', so it is reversible by query.
 */
async function main() {
  const args = process.argv.slice(2);
  const schoolId = args[args.indexOf('--school') + 1];
  const apply = args.includes('--apply');
  if (!args.includes('--school') || !schoolId) { console.error('Pass --school <schoolId>'); process.exit(1); }
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('MONGODB_URI not set'); process.exit(1); }

  await mongoose.connect(uri, { autoIndex: false });
  const db = mongoose.connection.db!;
  const deleted = await db.collection('students')
    .find({ schoolId, isDeleted: true }, { projection: { _id: 1, fullName: 1, class: 1, section: 1 } }).toArray();
  const deletedIds = deleted.map((s) => String(s._id));
  const records = await FeeRecord.find({ schoolId, isDeleted: false, studentId: { $in: deletedIds } })
    .select('studentId class section status paidAmount balance waivedAmount').lean<(DueLike & { studentId: string; class: string; section: string })[]>();
  const plan = planDueClosure(records);
  const students = new Set(records.filter((r) => (r.balance ?? 0) > 0).map((r) => r.studentId));
  const byClass: Record<string, number> = {};
  for (const r of records) if ((r.balance ?? 0) > 0) byClass[`${r.class}-${r.section}`] = (byClass[`${r.class}-${r.section}`] ?? 0) + (r.balance ?? 0);

  console.log(`School ${schoolId}: ${deleted.length} deleted students, ${students.size} of them with open dues.`);
  console.log(`  Cancel ${plan.cancel.length} unpaid fee entries  (₹${plan.cancelledAmount.toLocaleString('en-IN')})`);
  console.log(`  Waive the rest of ${plan.waive.length} part-paid entries (₹${plan.waivedAmount.toLocaleString('en-IN')}); money already paid stays.`);
  console.log('  By class:', Object.entries(byClass).map(([k, v]) => `${k} ₹${v.toLocaleString('en-IN')}`).join(', ') || '—');

  if (!apply) {
    console.log('\nDry run — nothing written. Re-run with --apply to make these changes.');
  } else {
    await applyDueClosure(schoolId, plan, 'Cleanup: deleted students');
    console.log('\nApplied.');
  }
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
