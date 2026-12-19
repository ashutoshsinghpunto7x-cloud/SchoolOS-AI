import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import type { PersonalityProfile, SavePersonalityParentSummary } from '@schoolos/types';
import { personalityApi, type PersonalityLang } from './personality.shared';

type TextKey = 'hi' | 'en' | 'tryHi' | 'tryEn';
const FIELDS: { key: TextKey; hi: string; en: string; max: number }[] = [
  { key: 'hi', hi: 'बच्चे के बारे में, हिंदी में', en: 'About the child, in Hindi', max: 800 },
  { key: 'en', hi: 'बच्चे के बारे में, अंग्रेज़ी में', en: 'About the child, in English', max: 800 },
  { key: 'tryHi', hi: 'घर पर करने के लिए, हिंदी में', en: 'To try at home, in Hindi', max: 400 },
  { key: 'tryEn', hi: 'घर पर करने के लिए, अंग्रेज़ी में', en: 'To try at home, in English', max: 400 },
];

/** What parents will read about the survey. Nothing shows to them until the teacher saves it. */
export function ParentNoteEditor({ profile, lang, onSaved }: { profile: PersonalityProfile; lang: PersonalityLang; onSaved: () => void }) {
  const qc = useQueryClient();
  const t = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const saved = profile.parentSummary;
  const draft = useQuery({
    queryKey: ['personality', 'note-draft', profile.childId, profile.submittedAt],
    queryFn: () => personalityApi.draftParentSummary(profile.childId),
    enabled: !saved,
    staleTime: Infinity,
    retry: false,
  });
  const [edited, setEdited] = useState<Partial<Record<TextKey, string>>>({});
  const source: SavePersonalityParentSummary | undefined = saved ?? draft.data;
  const value = (key: TextKey) => edited[key] ?? source?.[key] ?? '';
  const ready = FIELDS.every((f) => value(f.key).trim());

  const save = useMutation({
    mutationFn: () => personalityApi.saveParentSummary(profile.childId, {
      hi: value('hi').trim(), en: value('en').trim(), tryHi: value('tryHi').trim(), tryEn: value('tryEn').trim(), fromAi: source?.fromAi,
    }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['personality', 'profile', profile.childId] });
      toast.success(t('अभिभावकों को दिखने लगा', 'Parents can see it now'));
      onSaved();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (draft.isLoading) {
    return (
      <p role="status" className="py-12 flex items-center justify-center gap-2 text-sm font-semibold text-gray-600">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" /> {t('अभिभावकों के लिए सारांश लिखा जा रहा है…', 'Writing the note for parents…')}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 m-0">
        {saved
          ? t(`अभिभावक यही पढ़ रहे हैं। ${saved.checkedByName ?? ''} ने जाँचा है।`, `Parents are reading this. Checked by ${saved.checkedByName ?? ''}.`)
          : source?.hi
            ? t('अभिभावक यही पढ़ेंगे। पढ़कर सुधारें, फिर भेजें।', 'This is what parents will read. Read it, correct it, then send it.')
            : t('सारांश अपने आप नहीं बन पाया। दो-तीन वाक्य खुद लिखें।', 'The note could not be written for you. Please write two or three sentences.')}
      </p>
      {FIELDS.map((f) => (
        <label key={f.key} className="block text-sm font-semibold text-gray-800">
          {f[lang]}
          <textarea
            value={value(f.key)}
            onChange={(e) => setEdited((v) => ({ ...v, [f.key]: e.target.value }))}
            maxLength={f.max}
            rows={f.key === 'hi' || f.key === 'en' ? 4 : 2}
            lang={f.key === 'hi' || f.key === 'tryHi' ? 'hi' : 'en'}
            className="mt-1.5 w-full rounded-xl border border-gray-300 bg-white p-3 text-base font-normal leading-relaxed text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20"
          />
        </label>
      ))}
      <button type="button" disabled={!ready || save.isPending} onClick={() => save.mutate()}
        className="w-full h-12 rounded-xl bg-[#1B2A4E] text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40">
        {save.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
        {saved ? t('बदलाव भेजें', 'Send the changes') : t('जाँच लिया, अभिभावकों को भेजें', 'Checked, send to parents')}
      </button>
    </div>
  );
}
