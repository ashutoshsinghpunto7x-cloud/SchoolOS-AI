import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useAccountantHome, usePrintReceipts } from '../../hooks/useAccountantHome';
import { DefaultersCard } from './DefaultersCard';
import { FeesByClassCard } from './FeesByClassCard';
import { InvoiceCard, type InvoiceStudent } from './InvoiceCard';
import { MoneyTodayCard } from './MoneyTodayCard';
import { ReceiptsCard } from './ReceiptsCard';

// Five cards that fill one laptop screen. The two rows break at different points, so
// the 16px gaps are columns of their own. Below 1280px wide there is no room for three
// across, so the cards stack in pairs and the page scrolls.
const GRID = cn(
  'h-full grid gap-y-4 auto-rows-[410px] grid-cols-[1fr_16px_1fr]',
  "[grid-template-areas:'fees_fees_fees'_'inv_._def'_'money_._rec']",
  'xl:auto-rows-auto xl:min-h-[748px] xl:grid-rows-[minmax(0,430fr)_minmax(0,352fr)]',
  'xl:grid-cols-[minmax(0,526fr)_16px_minmax(0,308fr)_16px_minmax(0,92fr)_16px_minmax(0,308fr)]',
  "xl:[grid-template-areas:'fees_fees_fees_._inv_inv_inv'_'def_._money_money_money_._rec']",
);
const CARDS = [
  { area: 'fees', bg: '#E3D2FC' }, { area: 'inv', bg: '#FFE8A8' }, { area: 'def', bg: '#FACECD' },
  { area: 'money', bg: '#D6EFDC' }, { area: 'rec', bg: '#BAE5F5' },
];

/** The accountant's home page on a laptop. Phones keep their own layout in AccountantDashboard. */
export function AccountantHome({ firstName }: { firstName: string }) {
  const { data: home, isLoading, error, refetch } = useAccountantHome();
  const receipts = usePrintReceipts();
  const [picked, setPicked] = useState<InvoiceStudent | null>(null);

  if (!home && !isLoading && error) {
    return (
      <Page>
        <div className="h-full min-h-[400px] flex flex-col items-center justify-center gap-4 text-center">
          <p className="text-[17px] text-[#1B2A4E]">Could not load your accounts page. {error.message}</p>
          <button type="button" onClick={() => void refetch()} className="h-11 px-6 rounded-full bg-[#1B2A4E] text-white text-[15px] font-semibold cursor-pointer">Try again</button>
        </div>
      </Page>
    );
  }

  const cards = home && {
    fees: <FeesByClassCard firstName={firstName} home={home} />,
    inv: <InvoiceCard home={home} picked={picked} onPick={setPicked} />,
    def: <DefaultersCard home={home} onOpen={setPicked} />,
    money: <MoneyTodayCard home={home} receipts={receipts} />,
    rec: <ReceiptsCard home={home} receipts={receipts} />,
  };
  return (
    <Page>
      <div className={GRID} aria-busy={!home}>
        {CARDS.map(({ area, bg }) => (
          <div key={area} style={{ gridArea: area }} className="min-w-0 min-h-0">
            {cards ? cards[area as keyof typeof cards] : <div className="h-full rounded-[32px] animate-pulse" style={{ backgroundColor: bg }} />}
          </div>
        ))}
      </div>
    </Page>
  );
}

const Page = ({ children }: { children: ReactNode }) => (
  // Everything below the 76px top menu.
  <div className="w-full h-[calc(100dvh-76px)] bg-[#FAF9FE] font-['DM_Sans',sans-serif] overflow-y-auto px-6 pb-6">{children}</div>
);
