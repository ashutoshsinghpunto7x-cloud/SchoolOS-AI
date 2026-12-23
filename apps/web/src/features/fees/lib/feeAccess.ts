import { useAuth } from '@/features/auth/hooks/useAuth';

/** Mirrors the server's fee routes: only these roles may assign fees or record payments. */
const FEE_WRITE_ROLES = new Set(['admin', 'accountant', 'reception']);
/** Roles allowed to send WhatsApp fee reminders (POST /communication/fees/send). */
const FEE_REMIND_ROLES = new Set(['admin', 'principal', 'accountant']);

/** What the signed-in user may do on the fee screens, so a button is never shown that the server will refuse. */
export function useFeeAccess(): { canWrite: boolean; canRemind: boolean } {
  const { user } = useAuth();
  const role = user?.role ?? '';
  return { canWrite: FEE_WRITE_ROLES.has(role), canRemind: FEE_REMIND_ROLES.has(role) };
}
