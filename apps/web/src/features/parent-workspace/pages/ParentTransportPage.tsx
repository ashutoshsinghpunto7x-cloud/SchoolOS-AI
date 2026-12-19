import { Bus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useParentLiveLocation } from '@/features/transport/hooks/useTransport';
import { LiveMap } from '@/features/transport/components/LiveMap';
import { CARD, ChildPills, LoadError, Loading, NoChildren, Notice, Page, ScreenHeader } from '../components/ui';
import { useParentWorkspace } from '../hooks/useParentWorkspace';
import { clock, dayMonth, todayIso } from '../lib/parentDates';
import { useParentLang } from '../lib/ParentLangContext';

export function ParentTransportPage() {
  const { data: workspace, activeChild } = useParentWorkspace();
  const { lang, t } = useParentLang();
  const { data: live, isLoading, isError, refetch } = useParentLiveLocation(activeChild?._id);
  const seenDay = live?.updatedAt && todayIso(new Date(live.updatedAt));
  const isToday = seenDay === todayIso();
  // A route nobody closed keeps its last place for days; that is not a moving bus.
  const running = live?.available && live.routeStatus === 'active' && isToday;
  const seenTime = live?.updatedAt && clock(new Date(live.updatedAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }), lang);
  const seenAt = seenDay && (isToday ? seenTime : `${dayMonth(seenDay, lang)}, ${seenTime}`);

  return (
    <>
      <ScreenHeader title={t('बस कहाँ है', 'Where is the bus')} />
      <Page>
        {workspace && !activeChild && <NoChildren />}
        <ChildPills />
        {isLoading && <Loading />}
        {isError && !live && <LoadError onRetry={() => void refetch()} />}
        {live && !live.available && (
          <div className={CARD}>
            <Notice text={t(
              'बस अभी नहीं दिख रही। या तो ड्राइवर ने आज का रूट शुरू नहीं किया है, या बच्चे की बस तय नहीं है।',
              'The bus is not showing. Either the driver has not started the route today, or your child has no bus yet.',
            )} />
          </div>
        )}
        {live?.available && (
          <>
            <section className={cn(CARD, 'p-4 flex items-center gap-3')}>
              <span className="w-12 h-12 rounded-full bg-[#EEF1F8] text-[#1F4AA0] flex items-center justify-center shrink-0"><Bus className="w-6 h-6" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold m-0">{live.vehicleNumber}</p>
                <p className="text-[15px] text-[#55607A] m-0">{[live.routeName, live.driverName && t(`ड्राइवर ${live.driverName}`, `driver ${live.driverName}`)].filter(Boolean).join(', ')}</p>
                {seenAt && <p className="text-[15px] text-[#55607A] m-0">{t(`${seenAt} की जगह`, `Seen at ${seenAt}`)}</p>}
              </div>
              <span className={cn('px-3 py-1 rounded-full text-sm font-semibold shrink-0', running ? 'bg-[#D2EFDB] text-[#14502C]' : 'bg-[#E3E8F2] text-[#38435C]')}>
                {running ? t('चल रही है', 'On the way') : t('अभी नहीं चल रही', 'Not running now')}
              </span>
            </section>
            {live.latitude != null && live.longitude != null && (
              <LiveMap latitude={live.latitude} longitude={live.longitude} popupLabel={live.vehicleNumber} height={380} />
            )}
          </>
        )}
      </Page>
    </>
  );
}

export default ParentTransportPage;
