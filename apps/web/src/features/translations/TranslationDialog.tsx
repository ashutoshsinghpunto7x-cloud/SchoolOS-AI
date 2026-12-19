import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import type { ApiResponse } from '@schoolos/types';
import type { TextTranslation } from '@/features/school-posts/types';
import { apiClient, extractErrorMessage } from '@/services/api';

export interface TranslatableText {
  title: string;
  description?: string;
  location?: string;
}

async function getDraft(text: TranslatableText): Promise<TextTranslation> {
  try {
    const res = await apiClient.post<ApiResponse<TextTranslation>>('/translations/draft', text);
    return res.data.data as TextTranslation;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

const FIELDS = [
  { key: 'title', label: 'Title', rows: 2, max: 400 },
  { key: 'description', label: 'Details', rows: 4, max: 4000 },
  { key: 'location', label: 'Place', rows: 1, max: 1000 },
] as const;

interface TranslationDialogProps {
  /** Exactly what the staff member typed. */
  text: TranslatableText;
  /** A translation that exists already; without it a draft is made. */
  initial?: TranslatableText;
  confirmLabel: string;
  /** Lets the text go out untranslated, e.g. when the automatic draft fails. */
  skipLabel?: string;
  isSaving?: boolean;
  error?: string;
  onConfirm: (translation: TranslatableText) => void;
  onSkip?: () => void;
  onClose: () => void;
}

/** Staff read (and correct) the other-language version before parents see it.
 *  Works both ways: typed in English gives Hindi, typed in Hindi gives English. */
export function TranslationDialog({ text, initial, confirmLabel, skipLabel, isSaving = false, error, onConfirm, onSkip, onClose }: TranslationDialogProps) {
  const titleId = useId();
  const panel = useRef<HTMLFormElement>(null);
  const target = /[\u0900-\u097F]/.test(text.title) ? 'English' : 'Hindi';
  const draft = useQuery({
    queryKey: ['translation-draft', text],
    queryFn: () => getDraft(text),
    enabled: !initial,
    staleTime: Infinity,
    retry: false,
  });
  const [edited, setEdited] = useState<Partial<TranslatableText>>({});
  const source = initial ?? draft.data;
  const value = (key: keyof TranslatableText) => edited[key] ?? source?.[key] ?? '';
  const fields = FIELDS.filter((f) => !!text[f.key]);
  const ready = fields.every((f) => value(f.key).trim());

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => opener?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !isSaving) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isSaving, onClose]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A portal still bubbles React events, so this must not submit the form behind it.
    e.stopPropagation();
    if (!ready || isSaving) return;
    onConfirm(Object.fromEntries(fields.map((f) => [f.key, value(f.key).trim()])) as unknown as TranslatableText);
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 font-['DM_Sans','Poppins',sans-serif]">
      <div className="absolute inset-0 bg-black/45" onClick={isSaving ? undefined : onClose} aria-hidden="true" />
      <form
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={submit}
        className="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 outline-none text-[#1B2A4E]"
      >
        <h2 id={titleId} className="text-lg font-bold m-0">Check the {target} for parents</h2>
        <p className="text-sm text-[#55607A] mt-1 mb-4">
          Parents who use the app in {target} will read this. Correct anything that sounds wrong.
        </p>

        {!initial && draft.isLoading ? (
          <p role="status" className="flex items-center gap-2 py-10 justify-center text-sm font-semibold text-[#55607A] m-0">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> Writing the {target}…
          </p>
        ) : (
          <div className="space-y-4">
            {draft.isError && <p role="alert" className="text-sm text-[#8A4B00] bg-amber-50 rounded-xl px-3 py-2 m-0">{draft.error.message}</p>}
            {fields.map((f) => (
              <label key={f.key} className="block">
                <span className="block text-sm font-semibold">{f.label}</span>
                <span className="block text-sm text-[#55607A] whitespace-pre-line mt-0.5 mb-1.5">{text[f.key]}</span>
                <textarea
                  value={value(f.key)}
                  onChange={(e) => setEdited((v) => ({ ...v, [f.key]: e.target.value }))}
                  rows={f.rows}
                  maxLength={f.max}
                  lang={target === 'Hindi' ? 'hi' : 'en'}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#CFC6B4] bg-white text-base leading-relaxed resize-y outline-none focus:border-[#254A9A] focus:ring-2 focus:ring-[#254A9A]/15"
                />
              </label>
            ))}
          </div>
        )}

        {error && <p role="alert" className="text-sm font-medium text-red-600 mt-3 mb-0">{error}</p>}
        <div className="mt-5 flex flex-col sm:flex-row-reverse gap-2">
          <button type="submit" disabled={!ready || isSaving} className="h-11 px-6 rounded-xl bg-[#1B2A4E] hover:bg-[#254A9A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50">
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </button>
          <button type="button" onClick={onClose} disabled={isSaving} className="h-11 px-5 rounded-xl border border-[#E8E2D6] bg-white text-sm font-semibold disabled:opacity-50">Back</button>
          {onSkip && !draft.isLoading && (
            <button type="button" onClick={onSkip} disabled={isSaving} className="h-11 px-3 sm:mr-auto text-sm font-semibold text-[#55607A] underline underline-offset-2 disabled:opacity-50">
              {skipLabel}
            </button>
          )}
        </div>
      </form>
    </div>,
    document.body,
  );
}
