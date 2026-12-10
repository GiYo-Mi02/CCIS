import { Bell, ChevronRight } from 'lucide-react';
import { useAdmin } from '../AdminContext';
import { adminNotices } from '../navigation';
import { usePopover } from '../ui/usePopover';

export default function NotificationBell() {
  const { activity, setActiveSection } = useAdmin();
  const { open, setOpen, ref } = usePopover<HTMLDivElement>();
  const notices = adminNotices(activity?.data);
  const total = notices.reduce((sum, notice) => sum + notice.count, 0);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        id="admin-notifications-btn"
        aria-expanded={open}
        aria-label={total ? `Notifications, ${total} waiting` : 'Notifications'}
        onClick={() => setOpen(!open)}
        className="relative grid size-11 place-items-center rounded-lg text-ink-soft hover:bg-forest/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-forest"
      >
        <Bell size={20} aria-hidden="true" />
        {total > 0 && (
          <span aria-hidden="true" className="absolute top-1 right-0.5 min-w-5 rounded-full bg-sun px-1 py-0.5 text-center text-xs leading-none font-bold text-ink tabular-nums ring-2 ring-card">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-17 z-50 overflow-hidden rounded-xl border border-forest/20 bg-card shadow-lift sm:absolute sm:inset-x-auto sm:top-13 sm:right-0 sm:w-88">
          <p className="border-b border-line px-4 py-3 text-sm font-bold">Waiting for you</p>
          {notices.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-ink-soft">
              {activity?.failed ? 'Counts could not be loaded. They will be checked again shortly.' : 'Nothing right now.'}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {notices.map(notice => (
                <li key={notice.key}>
                  <button
                    type="button"
                    onClick={() => { setActiveSection(notice.section); setOpen(false); }}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium hover:bg-admin-bg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest"
                  >
                    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-sun" />
                    <span className="flex-1">{notice.text}</span>
                    <ChevronRight size={16} aria-hidden="true" className="text-ink-soft" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
