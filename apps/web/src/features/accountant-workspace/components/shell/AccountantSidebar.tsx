import { useState } from 'react';
import { Banknote, BarChart3, FilePlus2, Scale, ScrollText, Wallet } from 'lucide-react';
import { DeskSidebar, type DeskLink, type DeskLinkGroup } from '@/components/dashboard/shell/DeskSidebar';
import { DownloadMenu } from './AccountantRail';
import { ConcessionDialog } from './ConcessionDialog';
import { MORE_LINKS, RAIL_LINKS } from './accountantNav';

const rail = (...labels: string[]): DeskLink[] => labels.map((label) => RAIL_LINKS.find((l) => l.label === label)!);

const GROUPS: DeskLinkGroup[] = [
  { title: 'Fees', links: [
    ...rail('Collect fee'),
    { label: 'All fees', icon: ScrollText, path: '/accountant/fee-records' },
    { label: 'Invoices', icon: FilePlus2,  path: '/accountant?tab=invoice' },
    ...rail('Receipts', 'Fee plans', 'Concessions', 'Bus fees', 'Refunds'),
  ] },
  { title: 'Payments', links: [
    { label: 'Expenses', icon: Banknote, path: '/accountant/expenses' },
    ...rail('Vendors'),
    { label: 'Salaries', icon: Wallet, path: '/accountant/salary' },
    ...rail('Payslips', 'Cheques'),
  ] },
  { title: 'Office', links: [
    { label: 'Reports', icon: BarChart3, path: '/accountant/reports' },
    { label: 'Financial reports', icon: Scale, path: '/accountant/financial-reports' },
    ...rail('Messages', 'Download'),
  ] },
];
// "Fee records" is "All fees" above.
const MORE = MORE_LINKS.filter((l) => l.label !== 'Fee records');

export function AccountantSidebar() {
  const [concession, setConcession] = useState(false);
  return (
    <>
      <DeskSidebar label="Accounts" home="/accountant" groups={GROUPS} more={MORE}
        onAction={(a) => { if (a === 'concession') setConcession(true); }}
        flyouts={{ download: (close) => <DownloadMenu onDone={close} /> }} />
      {concession && <ConcessionDialog onClose={() => setConcession(false)} />}
    </>
  );
}
