import { useState } from 'react';
import { ArrowRight, CheckCircle2, History, RotateCcw, Undo2 } from 'lucide-react';
import { api } from '../api';
import { Badge, StatusDot } from '../components/Badge';

export function HistoryPage({ disruptions, versions, onUndo, undoLoading, onDataUpdated }) {
  const [restoringVer, setRestoringVer] = useState(null);
  const [selectedVer, setSelectedVer] = useState(null);
  const [feedback, setFeedback] = useState('');

  const handleRestore = async (verNum) => {
    setRestoringVer(verNum);
    setFeedback('');
    try {
      const res = await api.restoreVersion(verNum);
      setFeedback(res.message);
      await onDataUpdated?.();
    } catch (err) {
      setFeedback(err.message);
    } finally {
      setRestoringVer(null);
    }
  };

  const currentVersion = versions.find((v) => v.is_current);
  const inspectVersion = selectedVer || currentVersion;

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="rounded-md border border-emerald-200 bg-success-soft px-4 py-2.5 text-[12px] text-success flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Version Snapshots & Rollback */}
      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-navy flex items-center gap-1.5">
              <History className="w-4 h-4 text-royal" />
              Timetable Version History
            </h2>
            <p className="text-[11px] text-muted">
              Every committed change creates a persistent snapshot. Rollback restores exact prior state.
            </p>
          </div>
          {currentVersion && currentVersion.version_number > 1 && (
            <button
              onClick={onUndo}
              disabled={undoLoading}
              className="px-3 py-1.5 rounded-md border border-line bg-white text-[12px] font-medium text-ink hover:bg-canvas inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Undo2 className="w-3.5 h-3.5 text-muted" />
              {undoLoading ? 'Undoing...' : 'Undo Last Change'}
            </button>
          )}
        </div>

        <div className="divide-y divide-line">
          {versions.map((v) => (
            <div
              key={v.id}
              onClick={() => setSelectedVer(v)}
              className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 cursor-pointer transition-colors ${
                inspectVersion?.version_number === v.version_number
                  ? 'bg-[#F0F4FF]/60'
                  : 'hover:bg-canvas/50'
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[12px] font-semibold text-navy">
                    v{v.version_number}
                  </span>
                  <span className="text-[13px] font-medium text-ink">{v.label}</span>
                  {v.is_current && <Badge variant="success">Current</Badge>}
                  {v.modified_count > 0 && (
                    <Badge variant="navy" mono>
                      {v.modified_count} modified
                    </Badge>
                  )}
                </div>
                <div className="text-[11px] text-muted mt-0.5 truncate">
                  {v.description || 'Snapshot'} · {new Date(v.created_at).toLocaleString('en-IN')}
                </div>
              </div>

              {!v.is_current && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRestore(v.version_number);
                  }}
                  disabled={restoringVer === v.version_number}
                  className="px-2.5 py-1.5 rounded-md border border-line bg-white text-[12px] font-medium text-ink hover:bg-canvas inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-muted" />
                  {restoringVer === v.version_number ? 'Restoring...' : `Restore v${v.version_number}`}
                </button>
              )}
            </div>
          ))}
        </div>

        {inspectVersion && (
          <div className="border-t border-line bg-canvas/40 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">
              Snapshot Preview — v{inspectVersion.version_number} ({inspectVersion.label})
            </div>
            <div className="overflow-x-auto bg-white border border-line rounded-md">
              <table className="w-full text-left text-[12px] border-collapse">
                <thead>
                  <tr className="bg-canvas/80 border-b border-line text-[10px] font-semibold uppercase tracking-wider text-muted">
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2">Subject</th>
                    <th className="px-3 py-2">Faculty</th>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {inspectVersion.snapshot.map((item) => (
                    <tr key={item.entry_code} className={item.status === 'rescheduled' ? 'bg-success-soft/40' : ''}>
                      <td className="px-3 py-2 font-mono">{item.start_time}–{item.end_time}</td>
                      <td className="px-3 py-2 font-mono font-medium">{item.class_name}</td>
                      <td className="px-3 py-2">{item.subject}</td>
                      <td className="px-3 py-2">{item.faculty_name}</td>
                      <td className="px-3 py-2 font-mono">{item.room_name}</td>
                      <td className="px-3 py-2">
                        <Badge variant={item.status === 'rescheduled' ? 'success' : 'neutral'}>
                          {item.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Disruption Audit Log */}
      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-line">
          <h2 className="text-[14px] font-semibold text-navy">Disruption &amp; Change Audit Log</h2>
          <p className="text-[11px] text-muted">Every analysed disruption, validation outcome, and before/after change</p>
        </div>

        {disruptions.length === 0 ? (
          <div className="px-4 py-10 text-center text-[13px] text-muted">
            No disruptions logged yet. Resolve an incident in the AI Rescue Center to record history.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {disruptions.map((d) => (
              <div key={d.id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12px] font-semibold text-navy">{d.code}</span>
                    <span className="text-[13px] font-medium text-ink">&ldquo;{d.raw_message}&rdquo;</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="navy" mono>{d.validation_outcome}</Badge>
                    <Badge
                      variant={
                        d.status === 'applied'
                          ? 'success'
                          : d.status === 'unresolved'
                            ? 'danger'
                            : 'neutral'
                      }
                    >
                      <StatusDot status={d.status} />
                      {d.status}
                    </Badge>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-muted">
                  Resource: {d.resource_name} ({d.resource_type}) · Window: {d.slot_label} · {new Date(d.created_at).toLocaleString('en-IN')}
                </div>

                {d.changes && d.changes.length > 0 && (
                  <div className="space-y-1.5">
                    {d.changes.map((ch) => (
                      <div key={ch.id} className="rounded border border-line bg-canvas/50 px-3 py-2 text-[12px]">
                        <div className="flex flex-wrap items-center gap-2 font-medium text-ink mb-0.5">
                          <span>{ch.class_name} · {ch.subject}</span>
                          <span className="font-mono text-[11px] text-muted">
                            {ch.before.slot_label} / {ch.before.faculty_name} / {ch.before.room_name}
                          </span>
                          <ArrowRight className="w-3 h-3 text-success" />
                          <span className="font-mono text-[11px] text-success font-medium">
                            {ch.after.slot_label} / {ch.after.faculty_name} / {ch.after.room_name}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted">{ch.reason}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
