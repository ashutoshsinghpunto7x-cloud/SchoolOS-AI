import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DeskPage } from '../components/DeskPage';
import { Note } from '../components/home/ui';
import { useBusRoutes } from '../hooks/useFrontOffice';
import { formatPhone, telHref } from '../lib';

/** Which bus, which driver, which children. The principal and admin make the changes. */
export function BusRoutesPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useBusRoutes();
  const [open, setOpen] = useState<string | null>(null);

  return (
    <DeskPage title="Bus routes" subtitle="Who travels on each bus. The principal or admin can change routes.">
      {!data ? <Note>{isLoading ? 'Loading buses…' : isError ? 'Buses could not be loaded. Check the internet and try again.' : ''}</Note>
        : data.length === 0 ? <Note>No buses have been added yet.</Note>
        : (
          <ul className="m-0 p-0 list-none space-y-3">
            {data.map((bus) => {
              const isOpen = open === bus._id;
              return (
                <li key={bus._id} className="rounded-[22px] bg-[#BAE5F5] p-2">
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : bus._id)}
                    className="w-full min-h-[56px] px-3 flex items-center gap-4 rounded-[16px] text-left cursor-pointer hover:bg-white/35">
                    <span className="flex-1 min-w-0">
                      <span className="block text-[17px] leading-[22px] font-bold text-[#1B2A4E]">{bus.routeName}</span>
                      <span className="block text-[14px] leading-5 text-[#27485A]">
                        {bus.vehicleNumber}, {bus.driverName ? `driver ${bus.driverName}` : 'no driver yet'}{bus.active ? '' : ', not running'}
                      </span>
                    </span>
                    <span className="text-[15px] font-semibold text-[#1B2A4E]">{bus.students.length} students</span>
                    <ChevronDown className={cn('w-5 h-5 text-[#1B2A4E] transition-transform', isOpen && 'rotate-180')} />
                  </button>
                  {isOpen && (
                    bus.students.length === 0 ? <Note>No students on this bus yet.</Note> : (
                      <ul className="m-0 mt-2 p-0 px-4 list-none rounded-[16px] bg-white">
                        {bus.students.map((s) => (
                          <li key={s._id} className="min-h-[48px] flex items-center justify-between gap-3 border-t first:border-t-0 border-[#E2F2F8] text-[15px] text-[#1B2A4E]">
                            <button type="button" onClick={() => navigate(`/students/${s._id}`)} className="min-w-0 truncate text-left cursor-pointer hover:underline">
                              <b className="font-semibold">{s.fullName}</b>, class {s.class} {s.section}
                            </button>
                            {s.parentPhone && <a href={telHref(s.parentPhone)} className="shrink-0 font-semibold tabular-nums hover:underline">{formatPhone(s.parentPhone)}</a>}
                          </li>
                        ))}
                      </ul>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </DeskPage>
  );
}
