import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, AlertCircle, ChevronRight, Users, CheckCircle2, AlertTriangle, Download, Search, X, Loader2, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { isPrincipalRole } from '@/features/auth/utils/roleHome';
import { useTermReportCardRoster, useGenerateClassTermReportCards, usePublishClassTermReportCards } from '../hooks/useTermReportCard';

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

function SkeletonRow() {
  return <div className="h-16 rounded-2xl bg-white teacher-glass-card shadow-sm animate-pulse" />;
}

export function TermReportCardRosterPage() {
  const { cls = '', section = '', academicYear = '' } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError } = useTermReportCardRoster(cls, section, academicYear);
  const { user } = useAuth();
  const canPublish = user?.role === 'admin' || isPrincipalRole(user?.role);
  const generateClass = useGenerateClassTermReportCards();
  const publishClass = usePublishClassTermReportCards();
  const [batchNote, setBatchNote] = useState<string | null>(null);

  const all = data?.rows ?? [];
  const counts = {
    generated: all.filter((r) => r.hasReportCard).length,
    published: all.filter((r) => r.status === 'published').length,
    stale: all.filter((r) => r.isStale && r.status !== 'published').length,
    warnings: all.filter((r) => r.hasReportCard && r.status !== 'published' && r.warningsCount > 0).length,
  };
  const clean = all.filter((r) => r.hasReportCard && r.status !== 'published' && !r.isStale && r.warningsCount === 0).length;

  const runGenerate = async () => {
    setBatchNote(null);
    try {
      const r = await generateClass.mutateAsync({ class: cls, section, academicYear });
      setBatchNote(`${r.generated} card${r.generated === 1 ? '' : 's'} generated${r.withWarnings ? ` · ${r.withWarnings} with items to review` : ''}${r.skippedPublished ? ` · ${r.skippedPublished} published left as is` : ''}${r.failed.length ? ` · ${r.failed.length} failed (${r.failed.map((f) => f.fullName).join(', ')})` : ''}`);
    } catch (err) { setBatchNote(err instanceof Error ? err.message : 'Could not generate the class'); }
  };
  const runPublish = async () => {
    setBatchNote(null);
    try {
      const r = await publishClass.mutateAsync({ class: cls, section, academicYear });
      setBatchNote(`${r.published} card${r.published === 1 ? '' : 's'} published${r.skipped.length ? ` · ${r.skipped.length} held back (marks changed or items to review)` : ''}`);
    } catch (err) { setBatchNote(err instanceof Error ? err.message : 'Could not publish the class'); }
  };

  const [search, setSearch] = useState('');
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data?.rows ?? [];
    return (data?.rows ?? []).filter((r) => q.split(/\s+/).every((t) => `${r.fullName} ${r.rollNumber ?? ''}`.toLowerCase().includes(t)));
  }, [data, search]);

  const templateNotPublished = data?.template && data.template.status !== 'published';
  const slots = data?.template?.examSlots;
  const termDatesMissing = !!slots && [slots.firstTerm, slots.finalTerm].some((t) => !t?.startDate || !t?.endDate);

  return (
    <div className="min-h-screen bg-[#FBF8F3] dark:bg-transparent">
      <div className="px-5 pt-6 pb-4 max-w-2xl mx-auto">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900 transition-colors mb-4 -ml-1 p-1" type="button">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>

        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-[24px] font-bold text-gray-900 dark:text-white tracking-tight">Class {cls} – {section}</h1>
            <p className="text-sm text-gray-500 dark:text-white/40 mt-1">{academicYear} · Generate the whole class, or pick a student.</p>
          </div>
          {!templateNotPublished && (data?.rows.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => navigate(`/term-report-cards/${cls}/${section}/${academicYear}/print-all`)}
              className="h-10 px-4 rounded-xl bg-[#1C2B4A] text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-3.5 h-3.5" /> Download Whole Class
            </button>
          )}
        </div>

        {templateNotPublished && (
          <div className="mt-4 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-sm font-semibold text-amber-800">This class's report card template is still a draft — publish it before generating cards.</p>
          </div>
        )}

        {!templateNotPublished && termDatesMissing && (
          <div className="mt-4 bg-amber-50 border border-amber-200 rounded-2xl p-3 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-800">
              Term dates aren't set on this class's template, so each card's attendance covers the whole year.
              Set them under Report Card Templates → Exam Mapping.
            </p>
          </div>
        )}

        {!templateNotPublished && all.length > 0 && (
          <div className="mt-4 bg-white teacher-glass-card rounded-2xl border border-gray-100 shadow-sm p-4">
            <p className="text-xs text-gray-500">
              {counts.generated} of {all.length} generated · {counts.published} published
              {counts.stale ? ` · ${counts.stale} need regenerating` : ''}
              {counts.warnings ? ` · ${counts.warnings} with items to review` : ''}
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                type="button" onClick={runGenerate} disabled={generateClass.isPending || publishClass.isPending}
                className="h-9 px-3.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 flex items-center gap-1.5 disabled:opacity-60"
              >
                {generateClass.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {generateClass.isPending ? 'Generating…' : counts.generated ? 'Regenerate all drafts' : 'Generate all'}
              </button>
              {canPublish && (
                <button
                  type="button" onClick={runPublish} disabled={!clean || generateClass.isPending || publishClass.isPending}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {publishClass.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Publish {clean} ready card{clean === 1 ? '' : 's'}
                </button>
              )}
            </div>
            {batchNote && <p className="text-xs text-gray-600 mt-2">{batchNote}</p>}
          </div>
        )}

        {(data?.rows.length ?? 0) > 0 && (
          <div className="relative mt-5">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student by name or roll no."
              className="w-full h-11 pl-10 pr-9 rounded-2xl border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#1B2A4E]/20"
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600" aria-label="Clear search">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 mt-6">
          {isLoading ? (
            <><SkeletonRow /><SkeletonRow /><SkeletonRow /></>
          ) : isError ? (
            <div className="bg-red-50 border border-red-100 rounded-2xl p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <p className="text-sm font-semibold text-red-700">Failed to load class roster — check that a report card template exists for this class and year.</p>
            </div>
          ) : (data?.rows.length ?? 0) === 0 ? (
            <div className="bg-white teacher-glass-card rounded-2xl border border-gray-100 p-8 text-center">
              <Users className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-gray-700">No active students in this class</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="bg-white teacher-glass-card rounded-2xl border border-gray-100 p-8 text-center">
              <Search className="w-10 h-10 text-gray-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-gray-700">No matching students</p>
            </div>
          ) : (
            rows.map((row) => (
              <button
                key={row.studentId} type="button"
                onClick={() => navigate(`/term-report-cards/${cls}/${section}/${academicYear}/student/${row.studentId}`)}
                className="w-full text-left flex items-center gap-4 bg-white teacher-glass-card rounded-2xl border border-gray-100 shadow-sm px-4 py-3.5 hover:shadow-md transition-shadow"
              >
                <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 flex items-center justify-center bg-[#EEF1F8]">
                  {row.photoUrl ? (
                    <img src={row.photoUrl} alt={row.fullName} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[13px] font-bold text-[#254A9A]">{initials(row.fullName)}</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-900 truncate">{row.fullName}</p>
                  <p className="text-xs text-gray-400 mt-0.5">Roll {row.rollNumber ?? '—'}</p>
                </div>
                {row.status === 'published' ? (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 rounded-full px-2 py-1 shrink-0">
                    <CheckCircle2 className="w-3 h-3" /> Published
                  </span>
                ) : row.isStale ? (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 rounded-full px-2 py-1 shrink-0">
                    <AlertTriangle className="w-3 h-3" /> Marks changed
                  </span>
                ) : row.warningsCount > 0 ? (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-amber-600 bg-amber-50 rounded-full px-2 py-1 shrink-0">
                    <AlertTriangle className="w-3 h-3" /> {row.warningsCount} warning{row.warningsCount === 1 ? '' : 's'}
                  </span>
                ) : row.hasReportCard ? (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-600 bg-emerald-50 rounded-full px-2 py-1 shrink-0">
                    <CheckCircle2 className="w-3 h-3" /> Generated
                  </span>
                ) : null}
                <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
