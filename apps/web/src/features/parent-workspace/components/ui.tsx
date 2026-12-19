import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { goBackOrFallback } from '@/lib/navigation';
import { useParentLang } from '../lib/ParentLangContext';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { KidAvatar } from './KidAvatar';

// Shared pieces of the parent screens: pale blue page, white cards with a soft blue
// edge, navy as the main colour, orange only for paying.

export const CARD = 'bg-white rounded-[20px] border border-[#D5E3F5]';

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <main className={cn('w-full max-w-[520px] mx-auto px-4 pt-4 space-y-3.5', className)}>{children}</main>;
}

export function LanguageToggle() {
  const { lang, setLang } = useParentLang();
  return (
    <div role="group" aria-label="भाषा / Language" className="flex items-center rounded-full bg-[#E4EBF7] shrink-0">
      {([['hi', 'अ', 'हिन्दी'], ['en', 'A', 'English']] as const).map(([id, letter, name]) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-label={name}
          aria-pressed={lang === id}
          onClick={() => setLang(id)}
          className={cn(
            'w-10 h-10 rounded-full text-[15px] font-semibold flex items-center justify-center transition-colors',
            lang === id ? 'bg-[#1B2A4E] text-white' : 'text-[#55607A]',
          )}
        >
          {letter}
        </button>
      ))}
    </div>
  );
}

/** Cream bar of every screen except home. */
export function ScreenHeader({ title, backTo = '/parent' }: { title: string; backTo?: string }) {
  const navigate = useNavigate();
  const { t } = useParentLang();
  return (
    <header className="print:hidden sticky top-0 z-20 bg-[#FDF8F0] border-b border-[#EFE7D8]">
      <div className="max-w-[520px] mx-auto h-16 px-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => goBackOrFallback(navigate, backTo)}
          aria-label={t('वापस', 'Back')}
          className="w-11 h-11 rounded-full bg-[#EEF1F8] text-[#1B2A4E] flex items-center justify-center shrink-0"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h1 className="flex-1 min-w-0 truncate text-lg font-semibold text-[#1B2A4E] m-0">{title}</h1>
        <LanguageToggle />
      </div>
    </header>
  );
}

/** One tap to another child. Hidden when there is only one. */
export function ChildPills({ className }: { className?: string }) {
  const { children, activeChild, setActiveChildId } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  if (children.length < 2) return null;
  return (
    <div role="group" aria-label={t('बच्चा चुनें', 'Choose child')} className={cn('flex gap-2 overflow-x-auto [scrollbar-width:none]', className)}>
      {children.map((c, i) => {
        const on = c._id === activeChild?._id;
        return (
          <button
            key={c._id}
            type="button"
            aria-pressed={on}
            onClick={() => setActiveChildId(c._id)}
            className={cn(
              'h-12 pl-1.5 pr-4 rounded-full flex items-center gap-2 shrink-0 text-[15px] font-semibold border transition-colors',
              on ? 'bg-[#1B2A4E] border-[#1B2A4E] text-white' : 'bg-white border-[#D5E3F5] text-[#1B2A4E]',
            )}
          >
            <KidAvatar child={c} index={i} size={36} />
            {names.first(c)}
          </button>
        );
      })}
    </div>
  );
}

export function Button({ tone = 'navy', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'navy' | 'orange' | 'light' }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'w-full min-h-[52px] px-5 rounded-full text-base font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-45',
        tone === 'orange' && 'bg-[#F5A83B] text-[#1B2A4E] hover:bg-[#EC9C2A]',
        tone === 'navy' && 'bg-[#1B2A4E] text-white hover:bg-[#263968]',
        tone === 'light' && 'bg-[#D9E6F8] text-[#1B2A4E] hover:bg-[#CBDCF4]',
        className,
      )}
    />
  );
}

/** Tappable line with an icon, used in menus. */
export function Row({ icon: Icon, label, sub, onClick, danger }: {
  icon: LucideIcon; label: string; sub?: string; onClick: () => void; danger?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-[60px] flex items-center gap-3 text-left">
      <span className={cn('w-11 h-11 rounded-full flex items-center justify-center shrink-0', danger ? 'bg-[#FBE9E8] text-[#B3261E]' : 'bg-[#EEF1F8] text-[#1F4AA0]')}>
        <Icon className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
      </span>
      <span className="flex-1 min-w-0">
        <span className={cn('block text-base font-semibold', danger ? 'text-[#B3261E]' : 'text-[#1B2A4E]')}>{label}</span>
        {sub && <span className="block text-sm text-[#55607A]">{sub}</span>}
      </span>
      {!danger && <ChevronRight className="w-5 h-5 text-[#55607A] shrink-0" aria-hidden="true" />}
    </button>
  );
}

export function Loading({ rows = 2 }: { rows?: number }) {
  const { t } = useParentLang();
  return (
    <div role="status" aria-label={t('खुल रहा है', 'Loading')} className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-24 rounded-[20px] bg-[#D9E6F8]/70 animate-pulse" />)}
    </div>
  );
}

/** Nothing to show, or something went wrong. */
export function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { t } = useParentLang();
  return (
    <div className="py-8 px-4 text-center">
      <p className="text-base text-[#55607A] m-0">{text}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-3 min-h-[44px] px-5 rounded-full bg-[#D9E6F8] text-[#1B2A4E] text-[15px] font-semibold">
          {t('फिर कोशिश करें', 'Try again')}
        </button>
      )}
    </div>
  );
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useParentLang();
  return <Notice text={t('यह नहीं खुल पाया। इंटरनेट देखकर फिर कोशिश करें।', 'This did not open. Check your internet and try again.')} onRetry={onRetry} />;
}

export function NoChildren() {
  const { t } = useParentLang();
  return (
    <div className={CARD}>
      <Notice text={t(
        'इस अकाउंट से अभी कोई बच्चा नहीं जुड़ा है। स्कूल कार्यालय से जुड़वाएँ।',
        'No child is linked to this account yet. Please ask the school office to link your child.',
      )} />
    </div>
  );
}

/** Small note under text no one at school has checked after machine translation. */
export function AutoTranslated() {
  const { t } = useParentLang();
  return <span className="block text-sm text-[#55607A]">{t('अपने आप हुआ अनुवाद', 'Translated automatically')}</span>;
}
