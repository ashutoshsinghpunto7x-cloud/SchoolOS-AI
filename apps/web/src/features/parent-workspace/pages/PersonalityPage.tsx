import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Loader2, MessageSquare, Sparkles } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { ParentScreenHeader } from '../components/ParentScreenHeader';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { PersonalityReport } from '@/features/personality-evaluation/PersonalityReport';
import { firstName, personalityApi, usePersonalityLang } from '@/features/personality-evaluation/personality.shared';
import { cn } from '@/lib/utils';

export function PersonalityPage() {
  const navigate = useNavigate();
  const { data: workspace, activeChild, setActiveChildId } = useParentWorkspace();
  const [lang, setLang] = usePersonalityLang();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['parent-personality', activeChild?._id],
    queryFn: () => personalityApi.getForParent(activeChild!._id),
    enabled: Boolean(activeChild?._id),
  });

  const profile = data?.profile ?? null;
  const name = activeChild ? firstName(activeChild.name) : (lang === 'hi' ? 'आपका बच्चा' : 'Your child');

  return (
    <div className="min-h-screen bg-[#FBF8F3]">
      <ParentScreenHeader
        title={lang === 'hi' ? 'स्वभाव और विकास' : 'Personality & growth'}
        subtitle={lang === 'hi' ? 'शिक्षक का अवलोकन, उपस्थिति और परीक्षा परिणाम' : "Teacher's observation, attendance and exam results"}
        children={workspace?.children}
        activeChild={activeChild}
        onSelectChild={setActiveChildId}
      />
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="flex justify-end">
          <div className="flex rounded-full border border-gray-200 bg-white p-0.5 text-xs font-semibold">
            {(['hi', 'en'] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)}
                className={cn('px-3 py-1 rounded-full', lang === l ? 'bg-[#1B2A4E] text-white' : 'text-gray-600')}>
                {l === 'hi' ? 'हिंदी' : 'English'}
              </button>
            ))}
          </div>
        </div>

        {isLoading && <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-gray-400" /></div>}
        {isError && <p className="text-center text-sm text-red-600 py-10">
          {lang === 'hi' ? 'रिपोर्ट लोड नहीं हो सकी। कृपया दोबारा प्रयास करें।' : "Couldn't load the report. Please try again."}
        </p>}
        {data && !profile && (
          <EmptyState icon={Sparkles}
            title={lang === 'hi' ? 'अभी रिपोर्ट उपलब्ध नहीं' : 'No report yet'}
            description={lang === 'hi'
              ? `${name} के कक्षा-शिक्षक हर दो महीने में एक छोटा सर्वे भरते हैं। जमा होते ही रिपोर्ट यहाँ दिखेगी।`
              : `${name}'s class teacher fills a short observation survey every two months. The report appears here once it is submitted.`} />
        )}
        {profile && <PersonalityReport profile={profile} lang={lang} />}

        <button type="button" onClick={() => navigate('/parent/teacher-feedback')}
          className="w-full flex items-center gap-3 rounded-2xl bg-white border border-gray-100 shadow-sm p-4 text-left hover:bg-gray-50">
          <span className="w-10 h-10 rounded-full bg-violet-50 text-violet-700 flex items-center justify-center shrink-0"><MessageSquare className="w-5 h-5" /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-bold text-gray-900">{lang === 'hi' ? 'शिक्षकों के बारे में प्रतिक्रिया दें' : 'Give feedback about the teachers'}</span>
            <span className="block text-xs text-gray-500">{lang === 'hi' ? 'साल में एक बार · कुछ आसान प्रश्न' : 'Once a year · a few easy questions'}</span>
          </span>
          <ChevronRight className="w-4 h-4 text-gray-300" />
        </button>
      </main>
    </div>
  );
}
