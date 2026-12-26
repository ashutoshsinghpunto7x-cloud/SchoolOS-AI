import { useState } from 'react';
import { Grip, Search } from 'lucide-react';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { useSchoolSettings } from '@/features/school-settings/hooks/useSchoolSettings';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';
import { AvatarPickerModal, MyAvatar } from '@/components/avatars/StaffAvatarCatalog';
import { ProfileMenu } from '@/components/topbar/Topbar';
import { cn } from '@/lib/utils';
import fnicLogo from '@/assets/illustrations/fnic-logo.webp';
import { openPhoneMenu } from './ui';

const ROLE: Record<string, string> = { principal: 'Principal & Director', incharge: 'Incharge', accountant: 'Accountant', admin: 'Administrator' };

/** Top of the phone home: school on the left, round buttons on the right. */
export function PhoneHomeHeader() {
  const { user } = useAuth();
  const { data: school } = useSchoolSettings();
  const [menu, setMenu] = useState(false);
  const [picking, setPicking] = useState(false);
  const role = user?.role ?? '';
  const accountant = role === 'accountant';
  const admin = role === 'admin';
  const [first, ...rest] = (school?.schoolName || 'FNIC School').split(' ');
  const initials = user ? `${user.firstName[0] ?? ''}${user.lastName[0] ?? ''}`.toUpperCase() : '';

  return (
    <header className="ph shrink-0 px-[15px]">
      <div className={cn('h-[56px] flex items-center', !accountant && 'border-b border-white/60')}>
        {/* multiply drops the logo's white square onto the blue */}
        <img src={school?.logoUrl || fnicLogo} alt="" className="w-[33px] h-[33px] object-contain mix-blend-multiply shrink-0" />
        <span className="w-px h-[27px] bg-[#1b2f5c] mx-[9px] shrink-0" />
        <div className="flex-1 min-w-0 pr-2 uppercase">
          <p className="truncate text-[14px] leading-[16px] font-bold">{accountant ? [first, ...rest].join(' ') : first}</p>
          <p className={cn('truncate text-[12.5px] leading-[15px]', accountant && 'normal-case')}>
            {accountant ? 'My Campus' : rest.join(' ')}
          </p>
        </div>
        <div className={cn('flex items-center shrink-0', accountant || admin ? 'gap-[13px]' : 'gap-[9px]')}>
          {!admin && (
            <button type="button" onClick={() => openPhoneMenu('search')} aria-label="Search" className="ph-round w-[30px] h-[30px] flex items-center justify-center">
              <Search className="w-[15px] h-[15px]" strokeWidth={2.1} />
            </button>
          )}
          <NotificationBell round />
          {!admin && !accountant && (
            <button type="button" onClick={() => openPhoneMenu()} aria-label="All sections" className="ph-round w-[30px] h-[30px] flex items-center justify-center">
              <Grip className="w-[15px] h-[15px]" strokeWidth={2.6} />
            </button>
          )}
          <div className="relative" data-profile-menu>
            <button type="button" onClick={() => setMenu((v) => !v)} aria-label="Open account menu" aria-expanded={menu}
              className={cn('w-[31px] h-[31px] rounded-full flex items-center justify-center text-[12px] font-bold border border-white/70',
                !user?.avatarPreset && 'ph-navy', !accountant && !user?.avatarPreset && '!text-[#F5B332]')}>
              {user?.avatarPreset ? <MyAvatar size={29} /> : initials}
            </button>
            {menu && (
              <ProfileMenu displayName={user ? `${user.firstName} ${user.lastName}` : ''} roleLabel={ROLE[role] ?? 'Staff'}
                showSettings={!accountant} onPickAvatar={() => setPicking(true)} onClose={() => setMenu(false)} />
            )}
          </div>
        </div>
      </div>
      <AvatarPickerModal open={picking} onClose={() => setPicking(false)} />
    </header>
  );
}
