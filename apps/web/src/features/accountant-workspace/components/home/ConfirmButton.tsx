import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { WhatsAppMark } from './ui';

/** Green WhatsApp button that messages real parents, so it asks for a second tap. `resetKey` drops a half-made confirm. */
export function ConfirmButton({ label, confirmLabel, onConfirm, busy, disabled, resetKey, className }: {
  label: string; confirmLabel: string; onConfirm: () => void; busy?: boolean; disabled?: boolean; resetKey: string; className?: string;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); }, [resetKey]);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(id);
  }, [armed]);

  return (
    <button type="button" disabled={disabled || busy}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}
      className={cn(
        'h-11 px-5 rounded-[12px] text-white text-[14.5px] font-semibold inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
        armed ? 'bg-[#1B2A4E]' : 'bg-[#13713F] hover:bg-[#0E5C32]', className,
      )}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <WhatsAppMark className="w-4 h-4" />}
      <span aria-live="polite">{armed ? confirmLabel : label}</span>
    </button>
  );
}
