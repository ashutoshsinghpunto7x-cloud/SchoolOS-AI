import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Sparkles, AlertCircle, ChevronRight, CalendarClock, Users } from 'lucide-react';
import { useTeacherClassSectionSubjectOptions } from '../hooks/useTeacherClassOptions';
import { goBackOrFallback } from '@/lib/navigation';
import { cn } from '@/lib/utils';

const ACCENTS = [
  { bg: 'bg-[#EAF6FF]', text: 'text-[#0284C7]' },
  { bg: 'bg-emerald-50', text: 'text-[#20C997]' },
  { bg: 'bg-amber-50', text: 'text-[#FFB547]' },
  { bg: 'bg-[#EEF1F8]', text: 'text-[#254A9A]' },
];

function SkeletonCard() {
  return <div className="h-20 rounded-2xl bg-white teacher-glass-card shadow-sm animate-pulse" />;
}

export function AcademicPlanHubPage() {
  const navigate = useNavigate();
  const { options: entries, isLoading, isError } = useTeacherClassSectionSubjectOptions();

  return (
    <div className="min-h-screen bg-[#FBF8F3] dark:bg-transparent font-['DM_Sans','Plus_Jakarta_Sans',sans-serif]">
      <div className="px-5 pt-6 pb-8 max-w-4xl mx-auto">
        <div className="flex items-center justify-between gap-3 mb-4">
          <button
            onClick={() => goBackOrFallback(navigate, '/teacher')}
            className="flex items-center gap-1.5 text-sm font-medium text-[#55607A] hover:text-[#1B2A4E] dark:text-white/60 dark:hover:text-white transition-colors -ml-1 p-1 cursor-pointer"
            type="button"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </button>

          <button
            type="button"
            onClick={() => navigate('/teacher/timetable')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-white dark:bg-white/10 border border-[#E8E2D6] dark:border-white/10 text-xs font-semibold text-[#1B2A4E] dark:text-white hover:bg-[#F3EEE3] transition-colors cursor-pointer"
          >
            <CalendarClock className="w-3.5 h-3.5 text-[#254A9A] dark:text-sky-300" />
            My Timetable
          </button>
        </div>

        <h1 className="text-[28px] sm:text-[34px] font-bold text-[#1B2A4E] dark:text-white tracking-tight leading-none m-0">
          Academic Plan
        </h1>
        <p className="text-sm sm:text-base text-[#55607A] dark:text-white/50 mt-2">
          Pick a class and subject — your day-by-day teaching plan is generated automatically from the syllabus, calendar, and exam dates.
        </p>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/teacher/weak-students')}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-2xl border border-[#E8E2D6] dark:border-white/10 bg-white dark:bg-white/5 text-sm font-semibold text-[#1B2A4E] dark:text-white shadow-xs hover:shadow-md transition-shadow cursor-pointer"
          >
            <Users className="w-4 h-4 text-[#254A9A] dark:text-sky-300" /> Weak students
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-6">
          {isLoading ? (
            <>
              <SkeletonCard />
              <SkeletonCard />
            </>
          ) : isError ? (
            <div className="sm:col-span-2 bg-red-50 border border-red-100 rounded-2xl p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <p className="text-sm font-semibold text-red-700">Failed to load your classes</p>
            </div>
          ) : entries.length === 0 ? (
            <div className="sm:col-span-2 bg-white teacher-glass-card rounded-2xl border border-[#E8E2D6] dark:border-transparent p-10 text-center">
              <Sparkles className="w-10 h-10 text-[#254A9A]/30 dark:text-white/20 mx-auto mb-3" />
              <p className="text-base font-semibold text-[#1B2A4E] dark:text-white/80">No subjects assigned</p>
              <p className="text-sm text-[#55607A] dark:text-white/40 mt-1">
                Your principal hasn&apos;t assigned you a subject on the timetable yet.
              </p>
            </div>
          ) : (
            entries.map((entry, i) => {
              const accent = ACCENTS[i % ACCENTS.length];
              return (
                <button
                  key={`${entry.cls}||${entry.section}||${entry.subjectName}`}
                  type="button"
                  onClick={() => navigate(`/teacher/academic-plan/${entry.cls}/${entry.section}/${encodeURIComponent(entry.subjectName)}`)}
                  className="w-full text-left flex items-center gap-4 bg-white teacher-glass-card rounded-2xl border border-[#E8E2D6] dark:border-transparent shadow-xs px-4 py-4 hover:shadow-md hover:border-[#254A9A]/30 transition-all cursor-pointer"
                >
                  <div className={cn('w-12 h-12 rounded-2xl flex items-center justify-center shrink-0', accent.bg)}>
                    <Sparkles className={cn('w-5 h-5', accent.text)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-[#1B2A4E] dark:text-white truncate m-0">{entry.subjectName}</p>
                    <p className="text-xs text-[#55607A] dark:text-white/40 mt-0.5 m-0">Class {entry.cls}–{entry.section}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#7B859D] dark:text-white/30 shrink-0" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
