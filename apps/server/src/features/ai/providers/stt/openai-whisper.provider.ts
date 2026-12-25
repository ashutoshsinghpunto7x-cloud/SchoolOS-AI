import OpenAI, { toFile } from 'openai';
import { ISTTProvider, TranscribeInput, TranscribeOutput } from './stt-provider.interface';
import { env } from '../../../../config/env';
import { logger } from '../../../../lib/logger';
import { WHISPER_USD_PER_MINUTE } from '../../ai-models';
import { aiUsageRepository } from '../../ai.repository';

/** Charged by length, which the reply does not give: worked out from a browser recording's usual size. */
const BYTES_PER_MINUTE = 16_000 * 60;

let _client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      maxRetries: 2,
      timeout: 30_000,
    });
  }
  return _client;
}

export const openaiWhisperProvider: ISTTProvider = {
  name: 'openai-whisper',

  isAvailable(): boolean {
    return Boolean(env.OPENAI_API_KEY);
  },

  async transcribe(input: TranscribeInput): Promise<TranscribeOutput> {
    const start = Date.now();
    try {
      const file = await toFile(input.buffer, input.filename, { type: input.mimetype });
      // Always translate to English rather than transcribing verbatim — teachers
      // dictate names in whatever language/script is natural (e.g. Hindi), but the
      // roster stores names in Latin script, so a same-language transcription would
      // never match. The translations endpoint transliterates proper nouns into
      // English/Latin script while translating the rest, which is what matching needs.
      const response = await getClient().audio.translations.create({
        file,
        model: 'whisper-1',
      });

      const durationMs = Date.now() - start;
      logger.info('[OpenAiWhisperProvider] Translation OK', { durationMs });
      aiUsageRepository.record({
        provider: 'openai', aiModel: 'whisper-1', promptTokens: 0, completionTokens: 0, totalTokens: 0,
        estimatedCostUsd: (input.buffer.length / BYTES_PER_MINUTE) * WHISPER_USD_PER_MINUTE,
        durationMs, feature: input.usage.feature, schoolId: input.usage.schoolId ?? 'SHARED',
      });

      return { text: response.text };
    } catch (err) {
      logger.error('[OpenAiWhisperProvider] Transcription failed', { err });
      throw err;
    }
  },
};
