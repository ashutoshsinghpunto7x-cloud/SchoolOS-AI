/** Run: npm run demo:akshay -w apps/server  — (re)adds Akshay Sharma to the pitch demo (see pitch-demo/akshay.ts). */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
import { addAkshayToDemo } from './pitch-demo/akshay';

(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
  await addAkshayToDemo();
  await mongoose.disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
