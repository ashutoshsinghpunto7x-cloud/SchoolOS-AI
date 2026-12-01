import { logger } from '../../../../lib/logger';
import { CreateCallInput, CreateCallOutput, IVoiceProvider } from './voice-provider.interface';

/**
 * Retell AI BYOC (Bring-Your-Own-Carrier) adapter.
 * Connects an Indian Plivo/Twilio/Exotel SIP trunk with low-latency conversational AI
 * and custom SchoolOS micro-agent WebSocket callbacks.
 */
export const retellVoiceProvider: IVoiceProvider = {
  name: 'retell',

  isAvailable(): boolean {
    return Boolean(process.env.RETELL_API_KEY && process.env.RETELL_FROM_NUMBER && process.env.RETELL_AGENT_ID);
  },

  async createCall(input: CreateCallInput): Promise<CreateCallOutput> {
    const res = await fetch('https://api.retellai.com/v2/create-phone-call', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RETELL_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from_number: process.env.RETELL_FROM_NUMBER,
        to_number: input.toNumber,
        override_agent_id: input.assistantId || process.env.RETELL_AGENT_ID,
        retell_llm_dynamic_variables: {
          first_message: input.assistant?.firstMessage ?? '',
          ...(input.metadata ?? {}),
        },
        metadata: input.metadata ?? {},
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      logger.error('[RetellVoiceProvider] Call initiation failed', { status: res.status, body });
      throw new Error(`Retell call failed (${res.status})`);
    }

    const data = (await res.json()) as { call_id?: string };
    return {
      provider: 'retell',
      callId: data.call_id ?? `retell_${Date.now()}`,
      status: 'queued',
    };
  },
};
