import { z } from 'zod';

/**
 * Ids of the illustrated avatars staff can pick in their profile. The artwork
 * lives in the web app (components/avatars/StaffAvatarCatalog.tsx); keep the
 * two lists in sync. Unknown ids are rejected so a stale client can't store junk.
 */
export const AVATAR_PRESET_IDS = [
  'av01', 'av02', 'av03', 'av04', 'av05', 'av06', 'av07', 'av08',
  'av09', 'av10', 'av11', 'av12', 'av13', 'av14', 'av15', 'av16',
] as const;

export const setAvatarSchema = z.object({
  /** null clears the choice (back to the default avatar). */
  avatarPreset: z.enum(AVATAR_PRESET_IDS).nullable(),
});
