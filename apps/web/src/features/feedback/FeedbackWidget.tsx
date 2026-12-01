import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { Loader2, Mic, MessageSquarePlus, Send, Square, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/services/api';
import { cn } from '@/lib/utils';
import { useVoice, type VoiceLang } from '@/features/principal-assistant/hooks/useVoice';

type Category = 'issue' | 'suggestion' | 'other';

const CATEGORIES: Array<{ key: Category; label: string }> = [
  { key: 'issue', label: 'Problem' },
  { key: 'suggestion', label: 'Suggestion' },
  { key: 'other', label: 'Other' },
];

/** Floating "Feedback" button available on every school dashboard. The user
 *  types or speaks; it lands in the Ops Centre Feedback screen. */
export function FeedbackWidget() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>('issue');
  const [message, setMessage] = useState('');
  const [lang, setLang] = useState<VoiceLang>('en-IN');
  const [usedVoice, setUsedVoice] = useState(false);
  const [sending, setSending] = useState(false);

  const [tab, setTab] = useState<'new' | 'mine'>('new');
  const mine = useQuery({
    queryKey: ['feedback', 'mine'],
    queryFn: async () => (await apiClient.get<{ data: Array<{ _id: string; message: string; status: string; reply?: string; repliedAt?: string }> }>('/feedback/mine')).data.data,
    enabled: open && tab === 'mine',
  });

  const voice = useVoice({
    lang,
    onFinalTranscript: (text) => {
      setUsedVoice(true);
      setMessage((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
    },
  });

  useEffect(() => {
    const openIt = () => { setTab('new'); setOpen(true); };
    window.addEventListener('schoolos:open-feedback', openIt);
    return () => window.removeEventListener('schoolos:open-feedback', openIt);
  }, []);

  const close = () => {
    voice.stopListening();
    setOpen(false);
  };

  const send = async () => {
    const text = message.trim();
    if (text.length < 3 || sending) return;
    voice.stopListening();
    setSending(true);
    try {
      await apiClient.post('/feedback', { category, message: text, page: pathname, viaVoice: usedVoice });
      toast.success('Thank you! Your feedback has been sent.');
      setMessage('');
      setUsedVoice(false);
      setOpen(false);
    } catch {
      toast.error('Could not send feedback. Please try again.');
    } finally {
      setSending(false);
    }
  };

  // The floating button would sit on top of the message box on the chat screen.
  const hideButton = pathname === '/chat' || pathname === '/teacher/chat';

  return (
    <>
      {!hideButton && <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Send feedback"
        className="fixed left-3 bottom-[76px] md:bottom-4 z-30 flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-2 text-xs font-semibold text-[#1B2A4E] shadow-[0_6px_20px_rgba(27,42,78,0.22)] ring-1 ring-[#1B2A4E]/15 active:scale-95"
      >
        <MessageSquarePlus className="h-4 w-4" />
        <span className="hidden sm:inline">Feedback</span>
      </button>}

      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={close}>
          <div
            role="dialog"
            aria-label="Send feedback"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-[#1B2A4E]">Send feedback</h2>
                <p className="text-xs text-gray-500">Facing a problem or have an idea? Tell us — type or speak.</p>
              </div>
              <button type="button" onClick={close} aria-label="Close" className="rounded-full p-1 text-gray-500 hover:bg-gray-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-3 flex gap-4 border-b border-gray-100 text-sm font-semibold">
              {([['new', 'New'], ['mine', 'My feedback']] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)}
                  className={cn('-mb-px border-b-2 pb-2', tab === k ? 'border-[#1B2A4E] text-[#1B2A4E]' : 'border-transparent text-gray-400')}>{l}</button>
              ))}
            </div>

            {tab === 'mine' ? (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {mine.isLoading && <p className="py-6 text-center text-sm text-gray-400">Loading…</p>}
                {mine.data?.length === 0 && <p className="py-6 text-center text-sm text-gray-400">You haven't sent any feedback yet.</p>}
                {mine.data?.map((f) => (
                  <div key={f._id} className="rounded-xl bg-[#FBF8F3] p-3 text-sm">
                    <p className="text-gray-800">{f.message}</p>
                    {f.reply ? (
                      <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800"><b>SchoolOS replied:</b> {f.reply}</p>
                    ) : (
                      <p className="mt-1 text-xs text-gray-400">{f.status === 'resolved' ? 'Resolved' : 'We have received this'}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (<>
            <div className="mb-3 flex gap-2">
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCategory(c.key)}
                  className={cn(
                    'flex-1 rounded-full border px-3 py-1.5 text-xs font-semibold',
                    category === c.key ? 'border-[#1B2A4E] bg-[#1B2A4E] text-white' : 'border-gray-200 text-gray-600',
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <textarea
              value={voice.listening && voice.interim ? `${message}${message ? ' ' : ''}${voice.interim}` : message}
              onChange={(e) => setMessage(e.target.value)}
              readOnly={voice.listening}
              rows={5}
              maxLength={4000}
              placeholder="Describe the problem or your suggestion…"
              className="w-full resize-none rounded-xl border border-gray-200 bg-[#FBF8F3] p-3 text-sm text-gray-800 outline-none focus:border-[#254A9A]"
            />

            {voice.voiceError && <p className="mt-1 text-xs text-red-600">{voice.voiceError}</p>}

            <div className="mt-3 flex items-center gap-2">
              {voice.supported && (
                <>
                  <button
                    type="button"
                    onClick={voice.listening ? voice.stopListening : voice.startListening}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold',
                      voice.listening ? 'animate-pulse bg-red-500 text-white' : 'bg-[#EEF1F8] text-[#254A9A]',
                    )}
                  >
                    {voice.listening ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-4 w-4" />}
                    {voice.listening ? 'Stop' : 'Speak'}
                  </button>
                  <button
                    type="button"
                    disabled={voice.listening}
                    onClick={() => setLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                    className="rounded-full border border-gray-200 px-2.5 py-2 text-xs font-semibold text-gray-600 disabled:opacity-50"
                    aria-label="Speaking language"
                  >
                    {lang === 'en-IN' ? 'English' : 'हिन्दी'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={send}
                disabled={sending || message.trim().length < 3}
                className="ml-auto flex items-center gap-1.5 rounded-full bg-[#1B2A4E] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </button>
            </div>
            </>)}
          </div>
        </div>
      )}
    </>
  );
}
