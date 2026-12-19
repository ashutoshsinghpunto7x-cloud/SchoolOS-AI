import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { ChildPills } from '../components/ui';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { useParentLang } from '../lib/ParentLangContext';

const QUESTIONS = [
  { hi: 'कितनी फ़ीस बकाया है?', en: 'How much fee is due?' },
  { hi: 'इस साल हाज़िरी कैसी है?', en: 'How is attendance this year?' },
  { hi: 'कौन-से विषय में मदद चाहिए?', en: 'Which subject needs help?' },
  { hi: 'अगली बैठक कब है?', en: 'When is the next meeting?' },
];

export function AskSheet() {
  const { activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const [text, setText] = useState('');
  const ask = useMutation({ mutationFn: (question: string) => parentWorkspaceApi.ask(activeChild!._id, question, lang) });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (!q || !activeChild || ask.isPending) return;
    ask.mutate(q);
    setText('');
  };

  return (
    <div className="space-y-3">
      <ChildPills />
      <div className="flex flex-wrap gap-2">
        {QUESTIONS.map((q) => (
          <button key={q.en} type="button" disabled={!activeChild || ask.isPending} onClick={() => ask.mutate(q[lang])}
            className="min-h-[44px] px-4 rounded-full border border-[#B9C8E0] bg-white text-[15px] font-medium text-[#1B2A4E] disabled:opacity-50">
            {q[lang]}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {(ask.isPending || ask.isSuccess || ask.isError) && (
          <div className="rounded-[20px] bg-[#EEF3FB] p-4">
            <p className="text-[15px] text-[#55607A] m-0">{ask.variables}</p>
            <p className="text-base font-medium text-[#1B2A4E] mt-1 mb-0">
              {ask.isPending ? t('देख रहे हैं…', 'Looking…')
                : ask.isError ? t('जवाब नहीं मिल पाया। फिर कोशिश करें।', 'Could not get an answer. Please try again.')
                : ask.data}
            </p>
          </div>
        )}
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300}
          aria-label={t('सवाल लिखें', 'Write your question')} placeholder={t('सवाल लिखें', 'Write your question')}
          className="flex-1 min-w-0 h-12 px-4 rounded-full border border-[#B9C8E0] text-base text-[#1B2A4E] placeholder:text-[#6B768F]" />
        <button type="submit" aria-label={t('पूछें', 'Ask')} disabled={!text.trim() || ask.isPending} className="w-12 h-12 rounded-full bg-[#1B2A4E] text-white flex items-center justify-center shrink-0 disabled:opacity-45">
          <Send className="w-5 h-5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
