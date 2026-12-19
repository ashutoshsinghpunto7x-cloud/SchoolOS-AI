import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { TermReportCardDocument } from '@/features/term-report-cards/components/TermReportCardDocument';
import { parentWorkspaceApi } from '../api/parent-workspace.api';
import { Button, CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, ScreenHeader } from '../components/ui';
import { useNames, useParentWorkspace } from '../hooks/useParentWorkspace';
import { useParentLang } from '../lib/ParentLangContext';
import { inAndroidApp } from '../lib/saveFile';

const DOC_WIDTH_PX = 1122; // 297mm at 96dpi (landscape A4)

/** The school's printed sheet, scaled to the phone. "Save" is the browser's print-to-PDF. */
export function ReportCardPage() {
  const { data: workspace, activeChild } = useParentWorkspace();
  const { t } = useParentLang();
  const names = useNames();
  const printId = `report-card-${useId().replace(/:/g, '')}`;
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  const [printing, setPrinting] = useState(false);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['parent-report-card', activeChild?._id],
    queryFn: () => parentWorkspaceApi.getReportCard(activeChild!._id),
    enabled: !!activeChild,
  });

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / DOC_WIDTH_PX));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Print only once the full-size copy below is on the page.
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(false);
    window.addEventListener('afterprint', done, { once: true });
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => window.print()); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); window.removeEventListener('afterprint', done); };
  }, [printing]);

  const save = () => {
    if (inAndroidApp()) {
      toast.info(t('ऐप में फ़ाइल सेव नहीं होती। Chrome में fnicschool.com खोलकर सेव करें।', 'The app cannot save files. Open fnicschool.com in Chrome to save it.'));
      return;
    }
    setPrinting(true);
  };

  const sheet = data?.available && data.reportCard && data.template && data.student ? (
    <TermReportCardDocument
      reportCard={data.reportCard}
      template={data.template}
      student={data.student}
      schoolSettings={data.schoolSettings}
      qrDataUri={data.qrDataUri}
      hideWarnings
    />
  ) : null;

  return (
    <>
      {printing && (
        <style>{`
          @page { size: A4 landscape; margin: 0; }
          @media print {
            body * { visibility: hidden; }
            #${printId}, #${printId} * { visibility: visible; }
            #${printId} { position: absolute; top: 0; left: 0; }
          }
        `}</style>
      )}
      <ScreenHeader title={t('रिपोर्ट कार्ड', 'Report card')} backTo="/parent/results" />
      <Page className="print:hidden lg:max-w-[1000px]">
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {isLoading && <Loading />}
        {isError && <LoadError onRetry={() => void refetch()} />}
        <div ref={frame}>
          {sheet && (
            <div className="overflow-hidden rounded-lg bg-white border border-[#D5E3F5]" style={{ height: DOC_WIDTH_PX * (210 / 297) * scale }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: DOC_WIDTH_PX }}>{sheet}</div>
            </div>
          )}
        </div>
        {data && !sheet && activeChild && (
          <div className={CARD}><Notice text={t(`${names.first(activeChild)} का रिपोर्ट कार्ड अभी नहीं आया है।`, `${names.first(activeChild)}'s report card is not out yet.`)} /></div>
        )}
        {sheet && <Button onClick={save}><Download className="w-5 h-5" aria-hidden="true" />{t('सेव करें या छापें', 'Save or print')}</Button>}
      </Page>
      {printing && sheet && <div id={printId} className="hidden print:block">{sheet}</div>}
    </>
  );
}

export default ReportCardPage;
