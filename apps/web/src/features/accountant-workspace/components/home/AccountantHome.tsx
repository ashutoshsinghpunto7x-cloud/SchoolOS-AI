import { useEffect, useState, type ReactNode } from 'react';
import { PanelTopOpen } from 'lucide-react';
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
  'xl:auto-rows-auto xl:min-h-[748px] xl:grid-rows-[minmax(0,440fr)_minmax(0,362fr)]',
  'xl:grid-cols-[minmax(0,576fr)_16px_minmax(0,337fr)_16px_minmax(0,104fr)_16px_minmax(0,338fr)]',
  "xl:[grid-template-areas:'fees_fees_fees_._inv_inv_inv'_'def_._money_money_money_._rec']",
);
// With the purple card hidden, the fee cards take the whole top row.
const GRID_WIDE = cn(
  'h-full grid gap-y-4 auto-rows-[410px] grid-cols-[1fr_16px_1fr]',
  "[grid-template-areas:'inv_inv_inv'_'def_._money'_'rec_rec_rec']",
  'xl:auto-rows-auto xl:min-h-[748px] xl:grid-rows-[minmax(0,440fr)_minmax(0,362fr)]',
  'xl:grid-cols-[minmax(0,576fr)_16px_minmax(0,337fr)_16px_minmax(0,104fr)_16px_minmax(0,338fr)]',
  "xl:[grid-template-areas:'inv_inv_inv_inv_inv_inv_inv'_'def_._money_money_money_._rec']",
);
const COLLAPSE_KEY = 'schoolos.accountantHome.feesCollapsed';
let nextSlot = 1;
/** student: undefined = nobody chosen yet (the first card then takes the top defaulter); null = cleared. */
interface Slot { id: number; student?: InvoiceStudent | null }

const CARDS = [
  { area: 'fees', bg: '#E3D2FC' }, { area: 'inv', bg: '#FFE8A8' }, { area: 'def', bg: '#FEE2DF' },
  { area: 'money', bg: '#DFF3E5' }, { area: 'rec', bg: '#D9EEF8' },
];

/** The accountant's home page on a laptop. Phones keep their own layout in AccountantDashboard. */
export function AccountantHome() {
  const { data: home, isLoading, error, refetch } = useAccountantHome();
  const receipts = usePrintReceipts();
  // Several fee cards can be open at once, one per family at the counter.
  const [slots, setSlots] = useState<Slot[]>([{ id: 0 }]);
  const [active, setActive] = useState(0);
  const [collapsed, setCollapsedState] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  const setCollapsed = (v: boolean) => { setCollapsedState(v); localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0'); };

  const pick = (id: number, student: InvoiceStudent | null) => {
    setActive(id);
    setSlots((cur) => cur.map((s) => (s.id === id ? { ...s, student } : s)));
  };
  const addSlot = () => {
    const id = nextSlot++;
    setSlots((cur) => [...cur, { id, student: null }]);
    setActive(id);
    setCollapsed(true); // Make room so the cards sit side by side.
  };
  const removeSlot = (id: number) => {
    const next = slots.filter((s) => s.id !== id);
    if (!next.length) return;
    setSlots(next);
    if (active === id) setActive(next[next.length - 1].id);
  };
  // The first card opens on the family that owes the most. Fix that choice once, so the card does not
  // jump to someone else when a payment re-sorts the defaulters list.
  const top = home?.defaulters.rows[0];
  useEffect(() => {
    if (!top) return;
    setSlots((cur) => cur.map((s) => (s.id === 0 && s.student === undefined
      ? { ...s, student: { studentId: top.studentId, name: top.studentName, classLabel: top.classLabel } } : s)));
  }, [top]);

  // A name clicked in the defaulters list opens in the card being worked on.
  const openFromList = (student: InvoiceStudent) => pick(slots.some((s) => s.id === active) ? active : slots[0].id, student);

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

  const invoiceCards = home && (
    <div className="h-full min-h-0 flex gap-4">
      {collapsed && (
        <button type="button" onClick={() => setCollapsed(false)} title="Show fees by class" aria-label="Show fees by class"
          className="w-14 shrink-0 rounded-[20px] bg-[#E3D2FC] hover:bg-[#D8C2FA] text-[#1B2A4E] flex flex-col items-center pt-5 gap-3 cursor-pointer">
          <PanelTopOpen className="w-5 h-5" />
          <span className="[writing-mode:vertical-rl] rotate-180 text-[15px] font-semibold">Fees by class</span>
        </button>
      )}
      <div className="flex-1 min-w-0 flex gap-4 overflow-x-auto">
        {slots.map((slot) => (
          <div key={slot.id} onFocusCapture={() => setActive(slot.id)} onPointerDown={() => setActive(slot.id)}
            className={cn('h-full min-w-0', slots.length > 1 ? 'flex-1 min-w-[440px]' : 'flex-1')}>
            <InvoiceCard home={home}
              picked={slot.student ?? null}
              onPick={(s) => pick(slot.id, s)}
              onClear={() => pick(slot.id, null)}
              onAdd={addSlot}
              onRemove={slots.length > 1 ? () => removeSlot(slot.id) : undefined}
              active={slots.length > 1 && active === slot.id} />
          </div>
        ))}
      </div>
    </div>
  );
  const cards = home && {
    fees: collapsed ? null : <FeesByClassCard home={home} onCollapse={() => setCollapsed(true)} />,
    inv: invoiceCards,
    def: <DefaultersCard home={home} onOpen={openFromList} />,
    money: <MoneyTodayCard home={home} receipts={receipts} />,
    rec: <ReceiptsCard home={home} receipts={receipts} />,
  };
  return (
    <Page>
      <div className={collapsed ? GRID_WIDE : GRID} aria-busy={!home}>
        {CARDS.filter(({ area }) => !(collapsed && area === 'fees')).map(({ area, bg }) => (
          <div key={area} style={{ gridArea: area }} className="min-w-0 min-h-0">
            {cards ? cards[area as keyof typeof cards] : <div className="h-full rounded-[20px] animate-pulse" style={{ backgroundColor: bg }} />}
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
