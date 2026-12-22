import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  DoorOpen,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { Badge, StatusDot } from '../components/Badge';
import { TimetableLegend, TimetableTable } from '../components/TimetableGrid';

const QUICK_EXAMPLES = [
  'Patil sir is on leave after 11.',
  'Lab 2 PCs are down today.',
  'Room 302 is unavailable after 12.',
];

export function OverviewPage({
  stats,
  timetable,
  resources,
  disruptions,
  versions,
  onNavigate,
  onQuickRescue,
}) {
  const [quickInput, setQuickInput] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    onQuickRescue(quickInput.trim());
  };

  const kpis = [
    {
      label: 'Scheduled Lectures',
      value: stats?.total_lectures ?? 0,
      sub: `Timetable v${stats?.current_version ?? 1}`,
      icon: CalendarClock,
      tone: 'text-navy',
    },
    {
      label: 'Active Disruptions',
      value: stats?.active_disruptions ?? 0,
      sub: stats?.active_disruptions > 0 ? 'Constrained in engine' : 'All clear',
      icon: ShieldAlert,
      tone: stats?.active_disruptions > 0 ? 'text-warning' : 'text-navy',
    },
    {
      label: 'Available Faculty',
      value: `${stats?.available_faculty ?? 0}/${stats?.total_faculty ?? 0}`,
      sub: 'With declared free slots',
      icon: Users,
      tone: 'text-navy',
    },
    {
      label: 'Available Rooms & Labs',
      value: `${stats?.available_rooms ?? 0}/${stats?.total_rooms ?? 0}`,
      sub: 'Unassigned free windows',
      icon: DoorOpen,
      tone: 'text-navy',
    },
    {
      label: 'Rescheduled Lectures',
      value: stats?.rescheduled_lectures ?? 0,
      sub: 'Validated & persisted',
      icon: CheckCircle2,
      tone: stats?.rescheduled_lectures > 0 ? 'text-success' : 'text-navy',
    },
    {
      label: 'Unresolved Conflicts',
      value: stats?.unresolved_conflicts ?? 0,
      sub: stats?.unresolved_conflicts > 0 ? 'Action required' : 'Zero conflicts',
      icon: AlertTriangle,
      tone: stats?.unresolved_conflicts > 0 ? 'text-danger' : 'text-navy',
    },
  ];

  const modifiedEntries = timetable.filter((t) => t.status === 'rescheduled');

  return (
    <div className="space-y-5">
      {!stats?.gemini_configured && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border border-red-200 bg-danger-soft px-4 py-3 text-[13px]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-danger">Gemini API key not configured</div>
              <div className="text-[12px] text-ink/80 mt-0.5">
                Set <code className="font-mono bg-white px-1 py-0.5 rounded border border-red-200 text-[11px]">GEMINI_API_KEY</code> in{' '}
                <code className="font-mono bg-white px-1 py-0.5 rounded border border-red-200 text-[11px]">backend/.env</code> to enable natural-language disruption extraction. No hardcoded AI responses are substituted.
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('settings')}
            className="shrink-0 px-3 py-1.5 rounded-md bg-white border border-red-200 text-danger text-[12px] font-medium hover:bg-red-50 transition-colors"
          >
            Check Settings
          </button>
        </div>
      )}

      {/* Quick Disruption Command Bar */}
      <section className="bg-surface border border-line rounded-md shadow-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-[13px] font-semibold text-navy flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-royal" />
              Report Timetable Disruption
            </h2>
            <p className="text-[12px] text-muted">
              Academic Disruptions. Intelligently Resolved. Describe what went wrong to launch the AI Rescue Center.
            </p>
          </div>
          <button
            onClick={() => onNavigate('rescue')}
            className="text-[12px] font-medium text-royal hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
          >
            Open Rescue Center <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Describe what went wrong with today's timetable..."
            className="flex-1 h-10 px-3.5 rounded-md border border-line bg-canvas/40 text-[13px] text-ink placeholder:text-muted focus:outline-none focus:bg-white focus:border-royal focus:ring-2 focus:ring-royal/15 transition"
          />
          <button
            type="submit"
            disabled={!quickInput.trim()}
            className="h-10 px-4 rounded-md bg-royal text-white text-[13px] font-medium hover:bg-royal-hover transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            Analyse Disruption
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
          <span className="text-[11px] text-muted mr-1">Try:</span>
          {QUICK_EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setQuickInput(ex)}
              className="text-[11px] px-2 py-0.5 rounded border border-line bg-canvas text-ink/80 hover:border-royal/50 hover:text-royal transition-colors"
            >
              {ex}
            </button>
          ))}
        </div>
      </section>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-surface border border-line rounded-md shadow-card p-3.5 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-medium text-muted leading-tight">{kpi.label}</span>
                <Icon className="w-3.5 h-3.5 text-muted shrink-0" />
              </div>
              <div className={`font-mono text-[22px] font-semibold tracking-tight tabular-nums leading-none ${kpi.tone}`}>
                {kpi.value}
              </div>
              <div className="text-[11px] text-muted mt-1.5 truncate">{kpi.sub}</div>
            </div>
          );
        })}
      </section>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Today's Timetable Preview */}
        <section className="xl:col-span-2 bg-surface border border-line rounded-md shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-navy">Today&apos;s Timetable Preview</h2>
              <p className="text-[11px] text-muted">Latest committed assignments across all classes</p>
            </div>
            <button
              onClick={() => onNavigate('timetable')}
              className="text-[12px] font-medium text-royal hover:underline inline-flex items-center gap-1"
            >
              Full Grid <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <TimetableTable entries={timetable} compact showOriginal />
          <div className="px-4 py-2.5 border-t border-line bg-canvas/50">
            <TimetableLegend />
          </div>
        </section>

        {/* Resource Availability Summary */}
        <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-line flex items-center justify-between">
            <div>
              <h2 className="text-[14px] font-semibold text-navy">Resource Availability</h2>
              <p className="text-[11px] text-muted">Remaining verified free windows</p>
            </div>
            <button
              onClick={() => onNavigate('resources')}
              className="text-[12px] font-medium text-royal hover:underline"
            >
              Manage
            </button>
          </div>
          <div className="divide-y divide-line text-[12px] flex-1">
            {(resources?.faculty || []).map((f) => (
              <div key={f.name} className="px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-ink flex items-center gap-1.5">
                    <StatusDot status={f.status} />
                    <span>{f.name}</span>
                    <span className="text-[10px] text-muted font-normal">Faculty</span>
                  </div>
                  <div className="font-mono text-[10px] text-muted mt-0.5 truncate">
                    {f.effective_free_windows.length > 0
                      ? `Free: ${f.effective_free_windows.join(', ')}`
                      : f.blocked_windows.length > 0
                        ? `Blocked: ${f.blocked_windows.join(', ')}`
                        : 'No declared free window'}
                  </div>
                </div>
                <Badge
                  variant={
                    f.status === 'available'
                      ? 'success'
                      : f.status === 'unavailable'
                        ? 'danger'
                        : 'neutral'
                  }
                >
                  {f.status}
                </Badge>
              </div>
            ))}
            {[...(resources?.rooms || []), ...(resources?.labs || [])]
              .filter((r) => r.declared_free_windows.length > 0 || r.blocked_windows.length > 0)
              .map((r) => (
                <div key={r.name} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-ink flex items-center gap-1.5">
                      <StatusDot status={r.status} />
                      <span>{r.room_type === 'lab' ? r.name : `Room ${r.name}`}</span>
                      <span className="text-[10px] text-muted font-normal capitalize">{r.room_type}</span>
                    </div>
                    <div className="font-mono text-[10px] text-muted mt-0.5 truncate">
                      {r.effective_free_windows.length > 0
                        ? `Free: ${r.effective_free_windows.join(', ')}`
                        : r.blocked_windows.length > 0
                          ? `Blocked: ${r.blocked_windows.join(', ')}`
                          : 'Occupied / no declared window'}
                    </div>
                  </div>
                  <Badge
                    variant={
                      r.status === 'available'
                        ? 'success'
                        : r.status === 'unavailable'
                          ? 'danger'
                          : 'neutral'
                    }
                  >
                    {r.status}
                  </Badge>
                </div>
              ))}
          </div>
        </section>
      </div>

      {/* Bottom 3-column operational strip */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Recent Disruptions */}
        <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-line flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-navy">Recent Disruptions</h2>
            <button onClick={() => onNavigate('history')} className="text-[11px] font-medium text-royal hover:underline">
              View All
            </button>
          </div>
          {disruptions.length === 0 ? (
            <div className="px-4 py-7 text-center text-[12px] text-muted">
              No disruptions recorded yet. Baseline schedule is active.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {disruptions.slice(0, 4).map((d) => (
                <div key={d.id} className="px-4 py-2.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="font-mono text-[11px] font-semibold text-navy">{d.code}</span>
                    <Badge
                      variant={
                        d.status === 'applied'
                          ? 'success'
                          : d.status === 'unresolved'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      {d.status}
                    </Badge>
                  </div>
                  <div className="text-ink truncate">{d.raw_message}</div>
                  <div className="font-mono text-[10px] text-muted mt-0.5">
                    {d.resource_name} · {d.slot_label}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Modifications */}
        <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-line flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-navy">Active Modifications</h2>
            <Badge variant={modifiedEntries.length > 0 ? 'success' : 'neutral'} mono>
              {modifiedEntries.length}
            </Badge>
          </div>
          {modifiedEntries.length === 0 ? (
            <div className="px-4 py-7 text-center text-[12px] text-muted">
              No lectures modified from the original baseline.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {modifiedEntries.map((m) => (
                <div key={m.entry_code} className="px-4 py-2.5 text-[12px]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-ink">
                      {m.class_name} · {m.subject}
                    </span>
                    <span className="font-mono text-[10px] text-success font-medium">
                      {m.slot_compact}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {m.faculty_name} · {m.room_name.toLowerCase().startsWith('lab') ? m.room_name : `Room ${m.room_name}`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* System Activity Timeline */}
        <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-line">
            <h2 className="text-[13px] font-semibold text-navy">System Activity Timeline</h2>
          </div>
          <div className="px-4 py-3 space-y-3">
            {versions.slice(0, 4).map((v) => (
              <div key={v.id} className="flex items-start gap-2.5 text-[12px]">
                <div className="mt-1 flex flex-col items-center">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      v.is_current ? 'bg-royal' : 'bg-slate-300'
                    }`}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-navy">
                      v{v.version_number}
                    </span>
                    <span className="font-medium text-ink truncate">{v.label}</span>
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {v.modified_count} modified · {v.is_current ? 'Active version' : 'Snapshot'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
