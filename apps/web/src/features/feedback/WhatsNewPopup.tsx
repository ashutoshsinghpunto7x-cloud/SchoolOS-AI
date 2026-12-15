import { useEffect, useState } from 'react';
import { MessageSquarePlus, Mic, BellRing, X } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { apiClient } from '@/services/api';
import { openFeedback as openFeedbackDialog } from './openFeedback';

/** Bump this id for each release you want announced — everyone sees it once. */
const RELEASE_ID = '2026-11-feedback';
export { OPEN_FEEDBACK_EVENT } from './openFeedback';

const SLIDES = [
  {
    icon: MessageSquarePlus,
    title: 'Tell us anything, from any screen',
    body: 'Tap your profile picture at the top and choose Feedback. Facing a problem or have an idea? Send it in a few taps.',
  },
  {
    icon: Mic,
    title: 'Just speak — it types for you',
    body: 'Tap Speak and say it in English or Hindi. Your words are typed out automatically.',
  },
  {
    icon: BellRing,
    title: 'We read it, and we reply',
    body: 'When our team replies or fixes your issue, you get a notification — and can see the reply under My feedback.',
  },
];

const shownThisSession = new Set<string>();

export function WhatsNewPopup() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const key = user ? `whatsNew:${RELEASE_ID}:${user.userId}` : null;

  useEffect(() => {
    if (!key) return;
    let seen = false;
    try { seen = localStorage.getItem(key) === '1'; } catch { /* private mode: rely on server */ }
    if (seen || shownThisSession.has(key)) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const markSeen = () => {
      try { localStorage.setItem(key, '1'); } catch { /* ignore */ }
      shownThisSession.add(key);
      apiClient.post(`/feedback/announcements/${RELEASE_ID}/seen`).catch(() => { /* best effort */ });
    };
    // Ask the server too, so a new browser/device/re-login doesn't show it again.
    apiClient
      .get<{ data: { seen: boolean } }>(`/feedback/announcements/${RELEASE_ID}/seen`)
      .then((r) => {
        if (cancelled) return;
        if (r.data.data.seen) {
          try { localStorage.setItem(key, '1'); } catch { /* ignore */ }
          return;
        }
        timer = setTimeout(() => { markSeen(); setOpen(true); }, 1800);
      })
      .catch(() => { /* if we can't confirm, stay quiet rather than nag */ });
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [key]);

  if (!open || !key) return null;

  const done = (openFeedback = false) => {
    try { localStorage.setItem(key, '1'); } catch { /* ignore */ }
    setOpen(false);
    if (openFeedback) openFeedbackDialog();
  };
  const slide = SLIDES[i];
  const Icon = slide.icon;
  const last = i === SLIDES.length - 1;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0b1437]/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-label="What's new" className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl">
        <button type="button" onClick={() => done()} aria-label="Close" className="absolute right-3 top-3 z-10 rounded-full p-1 text-white/80 hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <div className="bg-gradient-to-b from-[#0b1437] to-[#3b5aa8] px-6 pb-8 pt-6 text-center">
          <span className="rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">What's new</span>
          <div key={i} className="mx-auto mt-6 flex h-20 w-20 animate-[wnpop_.5s_cubic-bezier(.3,1.5,.5,1)] items-center justify-center rounded-full bg-white shadow-lg">
            <Icon className="h-9 w-9 text-[#254A9A]" />
          </div>
        </div>
        <div key={`t${i}`} className="animate-[wnfade_.4s_ease-out] px-6 pb-2 pt-5 text-center">
          <h2 className="text-lg font-bold text-[#1B2A4E]">{slide.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">{slide.body}</p>
        </div>
        <div className="flex justify-center gap-1.5 py-3">
          {SLIDES.map((_, n) => (
            <i key={n} className={`h-1.5 rounded-full transition-all ${n === i ? 'w-6 bg-[#1B2A4E]' : 'w-1.5 bg-gray-300'}`} />
          ))}
        </div>
        <div className="flex gap-2 px-6 pb-6">
          <button type="button" onClick={() => done()} className="rounded-full px-4 py-2.5 text-sm font-semibold text-gray-500">
            {last ? 'Later' : 'Skip'}
          </button>
          <button
            type="button"
            onClick={() => (last ? done(true) : setI(i + 1))}
            className="flex-1 rounded-full bg-[#1B2A4E] px-4 py-2.5 text-sm font-semibold text-white active:scale-95"
          >
            {last ? 'Try it now' : 'Next'}
          </button>
        </div>
      </div>
      <style>{`@keyframes wnpop{from{transform:scale(.4);opacity:0}}@keyframes wnfade{from{transform:translateY(10px);opacity:0}}`}</style>
    </div>
  );
}
