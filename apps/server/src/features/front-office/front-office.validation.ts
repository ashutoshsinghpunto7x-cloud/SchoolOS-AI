import { z } from 'zod';

// Helplines are 3 digits, landlines carry an STD code, so this is looser than
// the 10-digit mobile rule used for visitors.
const phone = z.string().trim().regex(/^\+?[\d\s-]{3,18}$/, 'Enter a valid phone number');
const optionalPhone = z.preprocess((v) => (v === '' ? undefined : v), phone.optional());
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const registerKindSchema = z.enum(['call', 'parcel', 'lost_found', 'certificate']);

export const saveContactSchema = z.object({
  name:  z.string().trim().min(2, 'Enter a name').max(120),
  work:  optionalText(120),
  phone,
  group: z.enum(['vendor', 'emergency', 'other']),
});

export const createRegisterEntrySchema = z.object({
  personName: z.string().trim().min(2, 'Enter a name').max(120),
  phone:      optionalPhone,
  subject:    z.string().trim().min(2, 'Say what it is').max(200),
  note:       optionalText(500),
});

export const listRegisterSchema = z.object({
  status: z.enum(['open', 'done']).optional(),
  page:   z.coerce.number().int().min(1).default(1),
  limit:  z.coerce.number().int().min(1).max(200).default(100),
});

export const markDoneSchema = z.object({ doneNote: optionalText(200) });
