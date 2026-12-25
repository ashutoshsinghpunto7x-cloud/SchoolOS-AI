// ── LLM Provider Interface ────────────────────────────────────────────────────
// Every LLM (OpenAI, Gemini, Claude, Grok) must implement this contract.
// Business logic calls this interface — never a concrete provider directly.

export interface AiCallTag { schoolId?: string; feature: string; communicationId?: string; conversationId?: string }

export interface LLMCompletionInput {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
  /** When true, instructs the model to respond with valid JSON only. */
  jsonResponse?: boolean;
  /** Optional image (data URI) to attach for vision-capable models. */
  imageDataUri?: string;
  /** Optional explicit model name or complexity tier ('fast' => OPENAI_MODEL, 'reasoning' => OPENAI_REASONING_MODEL). */
  model?: string;
  tier?: 'fast' | 'reasoning';
  /** Who the call is for. Required: the provider writes down every call's cost under it (Ops Centre →
   *  AI Usage). Leave schoolId out only for work shared by all schools, such as translations. */
  usage: AiCallTag;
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

/** A function the model may ask to have run. It only names it; the caller's own code decides and does the work. */
export interface LLMTool {
  name: string;
  description: string;
  /** JSON schema of the arguments. */
  parameters: Record<string, unknown>;
}

export interface LLMToolCall { id: string; name: string; arguments: string }

export type LLMChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: LLMToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

export interface LLMChatInput {
  model?: string;
  messages: LLMChatMessage[];
  tools: LLMTool[];
  /** 'required' = must use a tool this turn; 'none' = must answer in words. */
  toolChoice: 'auto' | 'required' | 'none';
  maxTokens?: number;
  /** Gives up after this long. A chat turn is better answered another way than kept waiting. */
  timeoutMs?: number;
  usage: AiCallTag;
}

export interface LLMChatOutput extends LLMCompletionOutput { toolCalls: LLMToolCall[] }

export interface ILLMProvider {
  readonly name: string;
  readonly model: string;
  isAvailable(): boolean;
  complete(input: LLMCompletionInput): Promise<LLMCompletionOutput>;
  chat?(input: LLMChatInput): Promise<LLMChatOutput>;
  embed?(texts: string[], model?: string, dimensions?: number): Promise<number[][]>;
}
