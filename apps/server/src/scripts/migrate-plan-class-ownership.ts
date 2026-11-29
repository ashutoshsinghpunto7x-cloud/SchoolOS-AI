/**
 * One-time migration for class-owned Academic Plans.
 *
 * Plans used to be unique per teacher+class+section+subject+year. They are now
 * unique per class+section+subject+year. If two teachers each have a plan for
 * the same class/subject/year (e.g. a teacher left and the new one generated
 * their own), the new unique index cannot build until one is resolved.
 *
 * For each duplicate group this keeps the plan with the MOST ticked-off
 * progress (ties: most recently updated) and moves the others, untouched, into
 * the `academicplans_archived_duplicates` collection. Nothing is deleted
 * without a copy. Dry-run by default.
 *
 * Run (dry):   npm run migrate:plan-class-ownership -w apps/server
 * Run (apply): npm run migrate:plan-class-ownership -w apps/server -- --apply
 */
import dns from 'dns';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

// Some networks refuse the SRV lookup `mongodb+srv://` needs when Node uses the
// OS-provided resolver. This script only: ask public DNS directly.
dns.setServers(['8.8.8.8', '1.1.1.1']);

import { AcademicPlan } from '../features/academic-plan/academic-plan.model';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const APPLY = process.argv.includes('--apply');

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) { console.error('MONGODB_URI not set'); process.exit(1); }
  await mongoose.connect(uri);

  const plans = await AcademicPlan.find({}).lean();
  const groups = new Map<string, typeof plans>();
  for (const p of plans) {
    const key = [p.schoolId, p.academicYearId, p.class, p.section ?? '', p.subject].join('|');
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }

  const progress = (p: (typeof plans)[number]) => p.days.filter((d) => d.status !== 'pending').length;
  let dupGroups = 0;
  let toArchive = 0;
  const archiveColl = mongoose.connection.collection('academicplans_archived_duplicates');

  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    dupGroups += 1;
    const sorted = [...list].sort((a, b) => progress(b) - progress(a) || +new Date(b.updatedAt) - +new Date(a.updatedAt));
    const [keep, ...rest] = sorted;
    console.log(`\nDuplicate: ${key}`);
    console.log(`  keep    ${String(keep._id)} teacher=${keep.teacherId} progress=${progress(keep)}`);
    for (const r of rest) {
      console.log(`  archive ${String(r._id)} teacher=${r.teacherId} progress=${progress(r)}`);
      toArchive += 1;
      if (APPLY) {
        await archiveColl.insertOne({ ...r, archivedAt: new Date(), archivedBecause: `duplicate of ${String(keep._id)}` });
        await AcademicPlan.deleteOne({ _id: r._id });
      }
    }
  }

  console.log(`\n${plans.length} plans, ${dupGroups} duplicate group(s), ${toArchive} to archive.`);
  if (!APPLY) console.log('Dry run — nothing changed. Re-run with --apply to archive the duplicates and build the index.');
  else {
    await AcademicPlan.createIndexes();
    console.log('Done. New class-scoped unique index is in place.');
  }
  await mongoose.disconnect();
}

main().catch((err) => { console.error(err); process.exit(1); });
