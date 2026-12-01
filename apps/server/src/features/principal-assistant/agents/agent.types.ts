export type MicroAgentId =
  | 'attendance'
  | 'fees'
  | 'admissions'
  | 'timetable'
  | 'people'
  | 'comms'
  | 'navigation';

export interface AgentCapabilityDoc {
  agentId: MicroAgentId;
  name: string;
  description: string;
  examples: string[];
  keywords: string[];
  /** Option ID prefixes or exact IDs owned by this micro-agent. */
  idPrefixes: string[];
}

export interface AgentMatch {
  agentId: MicroAgentId;
  score: number;
  matchedVia: 'hybrid' | 'lexical';
}
