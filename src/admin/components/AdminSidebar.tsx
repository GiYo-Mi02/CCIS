import { ArrowLeft, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useRolePreview } from '../../context/RolePreviewContext';
import { useAdmin } from '../AdminContext';
import { queueCount, visibleNav } from '../navigation';

interface AdminSidebarProps {
  collapsed?: boolean;
  /** Left out in the phone menu, which cannot be collapsed. */
  onToggle?: () => void;
  onNavigate?: () => void;
  onExitAdmin: () => void;
}

const rowClass = 'relative flex min-h-11 w-full items-center gap-3 rounded-lg text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white md:min-h-9';

export default function AdminSidebar({ collapsed = false, onToggle, onNavigate, onExitAdmin }: AdminSidebarProps) {
  const { activeSection, setActiveSection, activity } = useAdmin();
  const { effectiveRole, isRolePreviewing } = useRolePreview();
  const align = collapsed ? 'justify-center' : 'px-3';

  return (
    <div className="flex h-full flex-col bg-forest text-white">
      <div className={`flex h-16 shrink-0 items-center gap-3 border-b border-white/12 ${collapsed ? 'justify-center' : 'px-4'}`}>
        <img src="/images/CCIS-Logo.png" alt="" width={36} height={36} className="size-9 shrink-0 rounded-full bg-white object-contain" />
        {!collapsed && <p className="text-base leading-tight font-bold">CCIS Admin</p>}
      </div>

      <nav aria-label="Admin pages" className="admin-scrollbar min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {visibleNav(effectiveRole, isRolePreviewing).map((group, index) => (
          <div key={group.label} className={index === 0 ? '' : collapsed ? 'mt-2 border-t border-white/12 pt-2' : 'mt-3.5'}>
            {!collapsed && <p className="px-3 pb-1 text-xs font-semibold text-white/60">{group.label}</p>}
            <ul className="space-y-0.5">
              {group.pages.map(page => {
                const active = activeSection === page.id;
                const count = queueCount(page, activity?.data);
                const Icon = page.icon;
                return (
                  <li key={page.id}>
                    <button
                      type="button"
                      data-nav={page.id}
                      aria-current={active ? 'page' : undefined}
                      aria-label={count ? `${page.label}, ${count} waiting` : page.label}
                      title={collapsed ? page.label : undefined}
                      onClick={() => { setActiveSection(page.id); onNavigate?.(); }}
                      className={`${rowClass} ${align} ${active ? 'bg-white/16 font-bold' : 'font-medium text-white/80 hover:bg-white/8 hover:text-white'}`}
                    >
                      <Icon size={18} className="shrink-0" aria-hidden="true" />
                      {!collapsed && <span className="truncate">{page.label}</span>}
                      {count > 0 && (
                        <span aria-hidden="true" className={`min-w-5 rounded-full bg-sun px-1.5 py-0.5 text-center text-xs leading-none font-bold text-ink tabular-nums ${collapsed ? 'absolute top-0 right-0' : 'ml-auto'}`}>
                          {count > 99 ? '99+' : count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 space-y-0.5 border-t border-white/12 p-2">
        <button type="button" onClick={onExitAdmin} title={collapsed ? 'Public site' : undefined} aria-label="Go to the public site" className={`${rowClass} ${align} font-medium text-white/80 hover:bg-white/8 hover:text-white`}>
          <ArrowLeft size={18} className="shrink-0" aria-hidden="true" />
          {!collapsed && 'Public site'}
        </button>
        {onToggle && (
          <button type="button" onClick={onToggle} aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu'} className={`${rowClass} ${align} font-medium text-white/80 hover:bg-white/8 hover:text-white`}>
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <><PanelLeftClose size={18} className="shrink-0" aria-hidden="true" /> Collapse</>}
          </button>
        )}
      </div>
    </div>
  );
}
