export interface OutboundCallParams {
  toPhone: string;
  parentName: string;
  studentName: string;
  schoolName: string;
  /** Spoken script for interactive AI calls. */
  script?: string;
  /** Pre-recorded public HTTPS MP3 URL for one-way broadcast announcements. */
  audioUrl?: string;
  /** Optional metadata for webhook correlation. */
  metadata?: Record<string, string>;
}

export interface OutboundCallResult {
  provider: 'vapi' | 'exotel' | 'retell';
  callId: string;
  status: 'queued' | 'ringing' | 'failed';
}

export interface IVoiceCallProvider {
  readonly name: 'vapi' | 'exotel' | 'retell';
  isConfigured(): boolean;
  placeCall(params: OutboundCallParams): Promise<OutboundCallResult>;
}
