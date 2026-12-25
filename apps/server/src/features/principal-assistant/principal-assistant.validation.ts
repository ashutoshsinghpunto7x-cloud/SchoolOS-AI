import { z } from 'zod';

export const chatSchema = z.object({
  // A long dictated message is cut, not refused.
  message: z.string().trim().min(1, 'Message is required').transform((s) => s.slice(0, 1000)),
  // Last few text turns, so a short follow-up ("and for class 7?") can be understood.
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().transform((s) => s.slice(0, 1500)) }))
    .transform((turns) => turns.slice(-6))
    .optional(),
  /** The app says whether a card is still open; without it the server goes by what it last prepared. */
  cardWaiting: z.boolean().optional(),
});

export type ChatInput = z.infer<typeof chatSchema>;
