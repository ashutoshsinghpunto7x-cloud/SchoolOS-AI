/** Run: npm run demo:absent -w apps/server [-- 2026-12-28]  : marks demo teachers absent for today or the given date (see pitch-demo/absent-teachers.ts). */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
import { markDemoTeachersAbsent } from './pitch-demo/absent-teachers';

(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
  await markDemoTeachersAbsent(process.argv[2]);
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
