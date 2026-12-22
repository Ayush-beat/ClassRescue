import { Bell, Menu, Undo2 } from 'lucide-react';
import { Badge } from './Badge';

const PAGE_TITLES = {
  overview: { title: 'Academic Operations Overview', subtitle: 'Real-time disruption status and daily timetable health' },
  timetable: { title: 'Live Timetable', subtitle: 'Current committed schedule with original vs. modified tracking' },
  rescue: { title: 'AI Rescue Center', subtitle: 'Incident understanding, conflict validation, and recovery execution' },
  resources: { title: 'Resource Availability', subtitle: 'Explicitly declared free periods, load, and active blocks' },
  history: { title: 'Change History & Versions', subtitle: 'Full audit trail, version comparisons, and rollback controls' },
  notifications: { title: 'Student Notifications', subtitle: 'Concise announcements ready to share with class groups' },
  settings: { title: 'System Settings', subtitle: 'API configuration, conflict validation tester, and demo reset' },
  'admin-faculty': { title: 'Faculty Management', subtitle: 'Manage faculty profiles, eligible subjects, leave status, and teaching load' },
  'admin-classrooms': { title: 'Classroom Management', subtitle: 'Manage classrooms, seating capacity, availability status, and schedules' },
  'admin-labs': { title: 'Laboratory Management', subtitle: 'Manage laboratories, equipment status, outages, and practical compatibility' },
  'admin-availability': { title: 'Availability Management', subtitle: 'Timetable-based matrix of explicit free and unavailable periods' },
};

export function TopBar({
  activeTab,
  stats,
  notificationCount,
  onOpenMobile,
  onNavigate,
  onUndo,
  undoLoading,
}) {
  const meta = PAGE_TITLES[activeTab] || PAGE_TITLES.overview;
  const formattedDate = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  return (
    <header className="h-14 shrink-0 bg-surface border-b border-line px-4 lg:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobile}
          className="lg:hidden p-1.5 rounded-md border border-line text-muted hover:text-ink"
          aria-label="Open menu"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[15px] font-semibold text-navy truncate">{meta.title}</h1>
            <Badge variant={stats?.current_version > 1 ? 'success' : 'navy'} mono>
              v{stats?.current_version || 1}
            </Badge>
          </div>
          <p className="text-[11px] text-muted hidden sm:block truncate">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <div className="hidden md:flex flex-col items-end leading-tight mr-1">
          <span className="text-[11px] font-medium text-ink">Department of Computer Engineering</span>
          <span className="font-mono text-[10px] text-muted">{formattedDate}</span>
        </div>

        {stats?.current_version > 1 && (
          <button
            onClick={onUndo}
            disabled={undoLoading}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium text-ink bg-surface border border-line rounded-md hover:bg-canvas transition-colors disabled:opacity-50"
            title="Undo last committed timetable change"
          >
            <Undo2 className="w-3.5 h-3.5 text-muted" />
            <span>{undoLoading ? 'Undoing...' : 'Undo'}</span>
          </button>
        )}

        <button
          onClick={() => onNavigate('notifications')}
          className="relative p-1.5 rounded-md border border-line text-muted hover:text-navy hover:bg-canvas transition-colors"
          aria-label="View student notifications"
        >
          <Bell className="w-4 h-4" />
          {notificationCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-royal text-white font-mono text-[9px] font-semibold flex items-center justify-center">
              {notificationCount}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2 pl-2 border-l border-line">
          <div className="w-7 h-7 rounded-md bg-navy text-white text-[11px] font-semibold flex items-center justify-center">
            TC
          </div>
          <div className="hidden xl:block leading-tight">
            <div className="text-[12px] font-medium text-ink">Coordinator</div>
            <div className="text-[10px] text-muted">RSCOE Pune</div>
          </div>
        </div>
      </div>
    </header>
  );
}
