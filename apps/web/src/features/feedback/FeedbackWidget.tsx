import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { Loader2, Mic, Send, Square, X } from 'lucide-react';
import { OPEN_FEEDBACK_EVENT } from './openFeedback';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { savedParentLang } from '@/features/parent-workspace/lib/ParentLangContext';
import { toast } from 'sonner';
import { apiClient } from '@/services/api';
import { cn } from '@/lib/utils';
import { useVoice, type VoiceLang } from '@/features/principal-assistant/hooks/useVoice';

type Category = 'issue' | 'suggestion' | 'other';

const CATEGORIES: Array<{ key: Category; hi: string; en: string }> = [
  { key: 'issue', hi: 'परेशानी', en: 'Problem' },
  { key: 'suggestion', hi: 'सुझाव', en: 'Suggestion' },
  { key: 'other', hi: 'अन्य', en: 'Other' },
];

/** "Send feedback" dialog, mounted once in AppLayout. There is no on-screen
 *  button: it opens from the Feedback item in each role's header profile menu
 *  (via openFeedback()). The user types or speaks; it lands in the Ops Centre
 *  Feedback screen. */
export function FeedbackWidget() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  // Parents see this dialog in the language they picked; staff screens are in English.
  const isParent = user?.role === 'parent';
  const uiLang = isParent ? savedParentLang() : 'en';
  const t = (hi: string, en: string) => (uiLang === 'hi' ? hi : en);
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
    const openIt = () => {
      setTab('new');
      if (isParent) setLang(savedParentLang() === 'hi' ? 'hi-IN' : 'en-IN');
      setOpen(true);
    };
    window.addEventListener(OPEN_FEEDBACK_EVENT, openIt);
    return () => window.removeEventListener(OPEN_FEEDBACK_EVENT, openIt);
  }, [isParent]);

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
      toast.success(t('धन्यवाद! आपकी बात पहुँच गई।', 'Thank you! Your feedback has been sent.'));
      setMessage('');
      setUsedVoice(false);
      setOpen(false);
    } catch {
      toast.error(t('नहीं भेजा जा सका। फिर कोशिश करें।', 'Could not send feedback. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={close}>
          <div
            role="dialog"
            aria-label={t('ऐप के बारे में बताएँ', 'Send feedback')}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-start justify-between">
              <div>
                <h2 className="text-base font-bold text-[#1B2A4E]">{t('ऐप के बारे में बताएँ', 'Send feedback')}</h2>
                <p className="text-xs text-gray-500">{t('परेशानी या सुझाव, लिखकर या बोलकर बताएँ।', 'Facing a problem or have an idea? Tell us — type or speak.')}</p>
              </div>
              <button type="button" onClick={close} aria-label={t('बंद करें', 'Close')} className="rounded-full p-1 text-gray-500 hover:bg-gray-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-3 flex gap-4 border-b border-gray-100 text-sm font-semibold">
              {([['new', t('नया', 'New')], ['mine', t('मेरे संदेश', 'My feedback')]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)}
                  className={cn('-mb-px border-b-2 pb-2', tab === k ? 'border-[#1B2A4E] text-[#1B2A4E]' : 'border-transparent text-gray-400')}>{l}</button>
              ))}
            </div>

            {tab === 'mine' ? (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {mine.isLoading && <p className="py-6 text-center text-sm text-gray-400">{t('खुल रहा है…', 'Loading…')}</p>}
                {mine.data?.length === 0 && <p className="py-6 text-center text-sm text-gray-400">{t('आपने अभी कुछ नहीं भेजा है।', "You haven't sent any feedback yet.")}</p>}
                {mine.data?.map((f) => (
                  <div key={f._id} className="rounded-xl bg-[#FBF8F3] p-3 text-sm">
                    <p className="text-gray-800">{f.message}</p>
                    {f.reply ? (
                      <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800"><b>{t('जवाब:', 'SchoolOS replied:')}</b> {f.reply}</p>
                    ) : (
                      <p className="mt-1 text-xs text-gray-400">{f.status === 'resolved' ? t('ठीक हो गया', 'Resolved') : t('हमें मिल गया है', 'We have received this')}</p>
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
                  {c[uiLang]}
                </button>
              ))}
            </div>

            <textarea
              value={voice.listening && voice.interim ? `${message}${message ? ' ' : ''}${voice.interim}` : message}
              onChange={(e) => setMessage(e.target.value)}
              readOnly={voice.listening}
              rows={5}
              maxLength={4000}
              placeholder={t('परेशानी या सुझाव लिखें…', 'Describe the problem or your suggestion…')}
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
                    {voice.listening ? t('रोकें', 'Stop') : t('बोलें', 'Speak')}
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
                {t('भेजें', 'Send')}
              </button>
            </div>
            </>)}
          </div>
        </div>
  );
}
