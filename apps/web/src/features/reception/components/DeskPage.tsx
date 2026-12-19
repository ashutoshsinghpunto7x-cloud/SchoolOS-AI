import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { HEADING_FONT } from '../lib';

/** Common frame of the front-desk pages opened from the side rail. */
export function DeskPage({ title, subtitle, action, children }: { title: string; subtitle: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex-1 w-full bg-[#FAF9FE] font-['DM_Sans',sans-serif]">
      <div className="w-full max-w-[1100px] mx-auto px-4 lg:px-6 pt-4 lg:pt-2 pb-24 md:pb-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className={cn('m-0 text-[30px] leading-[36px] font-bold text-[#1B2A4E]', HEADING_FONT)}>{title}</h1>
            <p className="m-0 text-[15px] text-[#3F4B68]">{subtitle}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </div>
  );
}
