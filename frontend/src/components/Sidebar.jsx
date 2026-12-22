import {
  LayoutDashboard,
  CalendarClock,
  ShieldAlert,
  Users,
  History,
  Bell,
  Settings,
  UserCog,
  DoorOpen,
  FlaskConical,
  Grid3X3,
  X,
} from 'lucide-react';
import { Logo } from './Logo';

const OPERATIONS_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'timetable', label: 'Live Timetable', icon: CalendarClock },
  { id: 'rescue', label: 'AI Rescue Center', icon: ShieldAlert },
  { id: 'resources', label: 'Resource Availability', icon: Users },
  { id: 'history', label: 'Change History', icon: History },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const ADMIN_ITEMS = [
  { id: 'admin-faculty', label: 'Faculty Management', icon: UserCog },
  { id: 'admin-classrooms', label: 'Classroom Management', icon: DoorOpen },
  { id: 'admin-labs', label: 'Laboratory Management', icon: FlaskConical },
  { id: 'admin-availability', label: 'Availability Management', icon: Grid3X3 },
];

export function Sidebar({
  activeTab,
  onSelect,
  stats,
  mobileOpen,
  onCloseMobile,
}) {
  const renderNavItem = (item) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    return (
      <button
        key={item.id}
        onClick={() => {
          onSelect(item.id);
          onCloseMobile?.();
        }}
        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors ${
          isActive
            ? 'bg-[#F0F4FF] text-royal'
            : 'text-[#344054] hover:bg-canvas hover:text-navy'
        }`}
        aria-current={isActive ? 'page' : undefined}
      >
        <span className="flex items-center gap-2.5 truncate">
          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-royal' : 'text-muted'}`} />
          <span className="truncate">{item.label}</span>
        </span>
        {item.id === 'rescue' && stats?.active_disruptions > 0 && (
          <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded bg-warning-soft text-amber-800 border border-amber-200">
            {stats.active_disruptions}
          </span>
        )}
        {item.id === 'timetable' && stats?.current_version > 1 && (
          <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded bg-success-soft text-success border border-emerald-200">
            v{stats.current_version}
          </span>
        )}
      </button>
    );
  };

  const content = (
    <div className="flex h-full flex-col bg-surface border-r border-line w-[240px] shrink-0">
      <div className="flex items-center justify-between h-14 px-4 border-b border-line">
        <div className="flex items-center gap-2.5">
          <Logo size={26} />
          <div className="leading-tight">
            <div className="text-[14px] font-semibold text-navy tracking-tight">ClassRescue</div>
            <div className="text-[10px] font-medium text-muted">RSCOE · Comp. Engg.</div>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1 text-muted hover:text-ink rounded"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-2.5 py-3 overflow-y-auto space-y-4" aria-label="Main navigation">
        <div className="space-y-0.5">
          <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Operations
          </div>
          {OPERATIONS_ITEMS.map(renderNavItem)}
        </div>

        <div className="space-y-0.5 pt-3 border-t border-line">
          <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Administration
          </div>
          {ADMIN_ITEMS.map(renderNavItem)}
        </div>
      </nav>

      <div className="p-3 border-t border-line bg-canvas/60">
        <div className="flex items-center justify-between text-[11px] mb-1">
          <span className="text-muted font-medium">Gemini Engine</span>
          <span className="flex items-center gap-1.5 font-medium">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                stats?.gemini_configured ? 'bg-success' : 'bg-danger'
              }`}
            />
            <span className={stats?.gemini_configured ? 'text-success' : 'text-danger'}>
              {stats?.gemini_configured ? 'Connected' : 'Key Missing'}
            </span>
          </span>
        </div>
        <div className="font-mono text-[10px] text-muted truncate">
          {stats?.gemini_model || 'gemini-3.5-flash-lite'} · v{stats?.current_version || 1}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-full shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-navy/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
