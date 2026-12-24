import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { ExamResults } from '../components/ExamResults';
import { Button, CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, ScreenHeader } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useParentLang } from '../lib/ParentLangContext';

export function ResultsPage() {
  const navigate = useNavigate();
  const { data: workspace, activeChild, isLoading: loadingFamily } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-academics', activeChild?._id],
    queryFn: () => parentWorkspaceApi.getAcademics(activeChild!._id),
    enabled: !!activeChild,
  });

  return (
    <>
      <ScreenHeader title={t('रिपोर्ट कार्ड', 'Report card')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {(loadingFamily || isLoading) && <Loading rows={3} />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        {data && activeChild && (
          <>
            <ExamResults
              key={activeChild._id}
              data={data}
              child={activeChild}
              t={t}
              empty={<div className={CARD}><Notice text={t(`${names.first(activeChild)} के नंबर अभी नहीं आए हैं।`, `${names.first(activeChild)}'s marks are not out yet.`)} /></div>}
            />
            {data.hasReportCard && (
              <Button onClick={() => navigate('/parent/academics/report-card')}>
                <Download className="w-5 h-5" aria-hidden="true" />{t('रिपोर्ट कार्ड डाउनलोड करें', 'Download report card')}
              </Button>
            )}
          </>
        )}
      </Page>
    </>
  );
}
