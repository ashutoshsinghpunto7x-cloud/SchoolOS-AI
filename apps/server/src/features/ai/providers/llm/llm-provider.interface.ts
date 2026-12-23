// ── LLM Provider Interface ────────────────────────────────────────────────────
// Every LLM (OpenAI, Gemini, Claude, Grok) must implement this contract.
// Business logic calls this interface — never a concrete provider directly.

export interface LLMCompletionInput {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  /** When true, instructs the model to respond with valid JSON only. */
  jsonResponse?: boolean;
  /** Optional image (data URI) to attach for vision-capable models. */
  imageDataUri?: string;
  /** Optional explicit model name or complexity tier ('fast' => gpt-4o-mini, 'reasoning' => gpt-4o). */
  model?: string;
  tier?: 'fast' | 'reasoning';
  /** When given, the provider records this call's tokens and cost itself,
   *  tagged with the feature, so no caller can forget to (four callers did). */
  usage?: { schoolId?: string; feature: string };
}

export interface LLMCompletionOutput {
  content: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  model: string;
  durationMs: number;
  /** OpenAI's own signal for why generation stopped — "length" means the response was cut off by maxTokens (truncated JSON), not that the model chose to stop. Lets callers detect truncation deterministically instead of only inferring it from a JSON.parse failure. */
  finishReason?: string;
}

export interface ILLMProvider {
  readonly name: string;
  readonly model: string;
  isAvailable(): boolean;
  complete(input: LLMCompletionInput): Promise<LLMCompletionOutput>;
  embed?(texts: string[], model?: string, dimensions?: number): Promise<number[][]>;
}
