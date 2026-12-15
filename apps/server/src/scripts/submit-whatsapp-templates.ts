/**
 * Submits the not-yet-approved templates in whatsapp-template-catalog.ts to
 * Meta for review, and prints the status of every catalog template.
 *
 *   npx tsx src/scripts/submit-whatsapp-templates.ts <WABA_ID>            # dry run
 *   npx tsx src/scripts/submit-whatsapp-templates.ts <WABA_ID> --submit   # really submit
 *   npx tsx src/scripts/submit-whatsapp-templates.ts <WABA_ID> --status   # just list status
 *
 * WABA_ID = the WhatsApp Business Account ID (Meta Business Manager →
 * WhatsApp Accounts → the account → "WhatsApp Business Account ID"). It is
 * not the phone number ID. Reads WHATSAPP_ACCESS_TOKEN / WHATSAPP_API_VERSION
 * straight from apps/server/.env (does not boot the app, no DB needed) and
 * never prints the token. Templates already in Meta are skipped, so it is
 * safe to re-run. After Meta approves one, set `live: true` in the catalog.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { WHATSAPP_TEMPLATE_CATALOG } from '../features/communication/providers/whatsapp-template-catalog';

function loadEnv(): Record<string, string> {
  const file = path.resolve(__dirname, '../../.env');
  return Object.fromEntries(
    readFileSync(file, 'utf8').split('\n')
      .filter((l) => /^WHATSAPP_[A-Z_]+=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]),
  );
}

async function main() {
  const [wabaId, flag] = process.argv.slice(2);
  if (!wabaId || !/^\d{6,}$/.test(wabaId)) {
    console.error('Usage: submit-whatsapp-templates.ts <WABA_ID> [--submit | --status]');
    process.exit(1);
  }
  const env = loadEnv();
  if (!env.WHATSAPP_ACCESS_TOKEN) throw new Error('WHATSAPP_ACCESS_TOKEN is not set in apps/server/.env');
  const base = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v21.0'}/${wabaId}/message_templates`;
  const auth = { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` };

  const listRes = await fetch(`${base}?fields=name,status,category,language&limit=200`, { headers: auth });
  const list = (await listRes.json()) as { data?: Array<{ name: string; status: string; language: string }>; error?: { message: string } };
  if (list.error) throw new Error(`Could not read templates: ${list.error.message}`);
  const existing = new Map((list.data ?? []).map((t) => [`${t.name}:${t.language}`, t.status]));

  for (const t of WHATSAPP_TEMPLATE_CATALOG) {
    const status = existing.get(`${t.name}:${t.language}`);
    if (status || t.live || flag === '--status') {
      console.log(`${(status ?? (t.live ? 'LIVE?' : 'NOT SUBMITTED')).padEnd(14)} ${t.name}${t.live && !status ? '  (marked live but not found in this account!)' : ''}`);
      continue;
    }
    const payload = {
      name: t.name,
      language: t.language,
      category: t.category,
      components: [{ type: 'BODY', text: t.body, example: { body_text: [t.example] } }],
    };
    if (flag !== '--submit') {
      console.log(`WOULD SUBMIT   ${t.name} (${t.category})`);
      continue;
    }
    const res = await fetch(base, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = (await res.json()) as { id?: string; status?: string; error?: { message: string; error_user_msg?: string } };
    console.log(res.ok
      ? `SUBMITTED      ${t.name} → ${body.status ?? 'PENDING'} (id ${body.id})`
      : `REJECTED       ${t.name}: ${body.error?.error_user_msg ?? body.error?.message}`);
  }
  if (flag !== '--submit' && flag !== '--status') console.log('\nDry run — nothing was sent. Re-run with --submit to submit for review.');
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
