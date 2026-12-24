import { Outlet } from 'react-router-dom';
import { useBuddyTip } from '@/features/companion/useBuddyTip';

export function TeacherLayout() {
  useBuddyTip();
  return (
    // A flex column, so a full-height page (the staff chat) can fill the screen down to its composer.
    <div className="flex-1 w-full flex flex-col bg-[#FBF8F3]">
      <Outlet />
    </div>
  );
}
