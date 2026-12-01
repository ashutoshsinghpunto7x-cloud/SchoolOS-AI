import { logger } from '../../../../lib/logger';
import { CreateCallInput, CreateCallOutput, IVoiceProvider } from './voice-provider.interface';

/**
 * Exotel Indian PSTN carrier adapter for reliable +91 business-number outbound calls.
 * Ideal for one-way pre-recorded MP3 announcements and SIP-trunked interactive voice flows.
 */
export const exotelVoiceProvider: IVoiceProvider = {
  name: 'exotel',

  isAvailable(): boolean {
    return Boolean(
      process.env.EXOTEL_API_KEY &&
      process.env.EXOTEL_API_TOKEN &&
      process.env.EXOTEL_SID &&
      process.env.EXOTEL_CALLER_ID,
    );
  },

  async createCall(input: CreateCallInput): Promise<CreateCallOutput> {
    const sid = process.env.EXOTEL_SID!;
    const key = process.env.EXOTEL_API_KEY!;
    const token = process.env.EXOTEL_API_TOKEN!;
    const callerId = process.env.EXOTEL_CALLER_ID!;
    const subdomain = process.env.EXOTEL_SUBDOMAIN || 'api.exotel.com';
    const appId = process.env.EXOTEL_APP_ID || '';

    const form = new URLSearchParams({
      From: input.toNumber,
      CallerId: callerId,
      Url: `http://my.exotel.com/${sid}/exoml/start_voice/${appId}`,
      StatusCallback: process.env.EXOTEL_STATUS_CALLBACK_URL || '',
      CustomField: JSON.stringify(input.metadata ?? {}),
    });

    const auth = Buffer.from(`${key}:${token}`).toString('base64');
    const res = await fetch(`https://${subdomain}/v1/Accounts/${sid}/Calls/connect.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    if (!res.ok) {
      const body = await res.text();
      logger.error('[ExotelVoiceProvider] Call initiation failed', { status: res.status, body });
      throw new Error(`Exotel call failed (${res.status})`);
    }

    const data = (await res.json()) as { Call?: { Sid?: string } };
    return {
      provider: 'exotel',
      callId: data.Call?.Sid ?? `exotel_${Date.now()}`,
      status: 'queued',
    };
  },
};
