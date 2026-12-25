import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../../app';
import { env } from '../../config/env';
import { isFromMeta, webhookService } from './webhook.service';

const SECRET = 'test-app-secret';
// Odd spacing on purpose: the signature covers the exact bytes, not the parsed JSON.
const BODY = '{ "entry":  [] }';
const sign = (body: string, secret = SECRET) => `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;

describe('isFromMeta', () => {
  it('accepts only the exact body signed with our secret', () => {
    const raw = Buffer.from(BODY);
    expect(isFromMeta(raw, sign(BODY), SECRET)).toBe(true);
    expect(isFromMeta(Buffer.from('{"entry":[]}'), sign(BODY), SECRET)).toBe(false);
    expect(isFromMeta(raw, sign(BODY, 'other'), SECRET)).toBe(false);
    expect(isFromMeta(raw, undefined, SECRET)).toBe(false);
    expect(isFromMeta(raw, 'sha256=short', SECRET)).toBe(false);
    expect(isFromMeta(undefined, sign(BODY), SECRET)).toBe(false);
    expect(isFromMeta(raw, sign(BODY, ''), undefined)).toBe(false);
  });
});

describe('POST /communication/webhook', () => {
  const before = env.WHATSAPP_APP_SECRET;
  afterEach(() => { env.WHATSAPP_APP_SECRET = before; vi.restoreAllMocks(); });

  async function post(signature?: string): Promise<number> {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/communication/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(signature ? { 'X-Hub-Signature-256': signature } : {}) },
        body: BODY,
      });
      return res.status;
    } finally { server.close(); }
  }

  it('processes a signed update and refuses the rest', async () => {
    const handle = vi.spyOn(webhookService, 'handleIncoming').mockResolvedValue();
    env.WHATSAPP_APP_SECRET = SECRET;
    expect(await post(sign(BODY))).toBe(200);
    expect(handle).toHaveBeenCalledTimes(1);
    expect(await post()).toBe(403);
    expect(await post(sign(BODY, 'other'))).toBe(403);
    env.WHATSAPP_APP_SECRET = undefined;
    expect(await post(sign(BODY))).toBe(403);
    expect(handle).toHaveBeenCalledTimes(1);
  }, 30_000);
});
