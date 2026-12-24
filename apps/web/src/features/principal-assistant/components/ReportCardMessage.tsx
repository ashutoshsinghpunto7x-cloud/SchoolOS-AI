import { useNavigate } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { ExamResults } from '@/features/parent-workspace/components/ExamResults';
import type { ReportCardView } from '../api/principal-assistant.api';

/** The report card exactly as parents see it. The full printed sheet is one tap away. */
export function ReportCardMessage({ view, lang }: { view: ReportCardView; lang: 'en' | 'hi' }) {
  const navigate = useNavigate();
  const t = (hi: string, en: string) => (lang === 'hi' ? hi : en);
  const { detailPath } = view;
  return (
    <div className="w-full space-y-2.5 text-[#1B2A4E]">
      <ExamResults data={view.academics} child={{ grade: view.academics.child.grade, rollNumber: view.rollNumber }} t={t} />
      {detailPath && (
        <button
          type="button"
          onClick={() => navigate(detailPath)}
          className="w-full min-h-[44px] px-4 rounded-full bg-[#1B2A4E] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#263968] transition-colors cursor-pointer"
        >
          <FileText className="w-4 h-4" aria-hidden="true" />
          {t('विस्तृत रिपोर्ट कार्ड खोलें', 'Open detailed report card')}
        </button>
      )}
    </div>
  );
}
