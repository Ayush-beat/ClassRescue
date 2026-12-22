import { ArrowRight, FlaskConical, Info } from 'lucide-react';
import { Badge, StatusDot } from './Badge';

const STATUS_STYLE = {
  original: {
    row: 'bg-surface hover:bg-canvas/70',
    border: 'border-l-transparent',
    label: 'Original',
    badge: 'neutral',
  },
  affected: {
    row: 'bg-warning-soft/70 hover:bg-warning-soft',
    border: 'border-l-warning',
    label: 'Affected',
    badge: 'warning',
  },
  rescheduled: {
    row: 'bg-success-soft/60 hover:bg-success-soft',
    border: 'border-l-success',
    label: 'Rescheduled',
    badge: 'success',
  },
  unresolved: {
    row: 'bg-danger-soft/70 hover:bg-danger-soft',
    border: 'border-l-danger',
    label: 'Unresolved',
    badge: 'danger',
  },
};

export function TimetableTable({ entries, showOriginal = true, compact = false, onSelectEntry }) {
  if (!entries || entries.length === 0) {
    return (
      <div className="px-6 py-10 text-center text-[13px] text-muted">
        No timetable entries match the current filter.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-line bg-canvas/80 text-[11px] font-semibold uppercase tracking-wider text-muted">
            <th className={`px-4 ${compact ? 'py-2' : 'py-2.5'}`}>Time Slot</th>
            <th className={`px-4 ${compact ? 'py-2' : 'py-2.5'}`}>Class</th>
            <th className={`px-4 ${compact ? 'py-2' : 'py-2.5'}`}>Subject</th>
            <th className={`px-4 ${compact ? 'py-2' : 'py-2.5'}`}>Faculty</th>
            <th className={`px-4 ${compact ? 'py-2' : 'py-2.5'}`}>Room / Lab</th>
            <th className={`px-4 ${compact ? 'py-2' : 'py-2.5'}`}>Status</th>
            {!compact && <th className="px-4 py-2.5">Notes / Reason</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line text-[13px]">
          {entries.map((entry) => {
            const st = STATUS_STYLE[entry.status] || STATUS_STYLE.original;
            const timeChanged =
              entry.original_start_time &&
              (entry.start_time !== entry.original_start_time || entry.end_time !== entry.original_end_time);
            const facChanged =
              entry.original_faculty_name && entry.faculty_name !== entry.original_faculty_name;
            const roomChanged =
              entry.original_room_name && entry.room_name !== entry.original_room_name;

            return (
              <tr
                key={entry.entry_code}
                onClick={() => onSelectEntry?.(entry)}
                className={`border-l-[3px] transition-colors ${st.row} ${st.border} ${
                  onSelectEntry ? 'cursor-pointer' : ''
                }`}
              >
                <td className={`px-4 ${compact ? 'py-2.5' : 'py-3'} whitespace-nowrap`}>
                  <div className="font-mono text-[12px] font-medium text-navy tabular-nums">
                    {entry.slot_label || `${entry.start_time}–${entry.end_time}`}
                  </div>
                  {showOriginal && timeChanged && (
                    <div className="font-mono text-[10px] text-muted line-through">
                      was {entry.original_slot_label}
                    </div>
                  )}
                </td>
                <td className={`px-4 ${compact ? 'py-2.5' : 'py-3'} whitespace-nowrap`}>
                  <span className="font-mono text-[12px] font-semibold text-ink">
                    {entry.class_name}
                  </span>
                </td>
                <td className={`px-4 ${compact ? 'py-2.5' : 'py-3'}`}>
                  <div className="flex items-center gap-1.5 font-medium text-ink">
                    <span>{entry.subject}</span>
                    {entry.is_lab && (
                      <Badge variant="blue" className="py-0 px-1.5 text-[10px]">
                        <FlaskConical className="w-2.5 h-2.5" /> Lab
                      </Badge>
                    )}
                  </div>
                </td>
                <td className={`px-4 ${compact ? 'py-2.5' : 'py-3'} whitespace-nowrap`}>
                  <div className="flex items-center gap-1.5">
                    <span className={facChanged ? 'font-semibold text-success' : 'text-ink'}>
                      {entry.faculty_name}
                    </span>
                  </div>
                  {showOriginal && facChanged && (
                    <div className="text-[10px] text-muted flex items-center gap-1">
                      <span className="line-through">{entry.original_faculty_name}</span>
                      <ArrowRight className="w-2.5 h-2.5" />
                      <span className="text-success font-medium">{entry.faculty_name}</span>
                    </div>
                  )}
                </td>
                <td className={`px-4 ${compact ? 'py-2.5' : 'py-3'} whitespace-nowrap`}>
                  <span
                    className={`font-mono text-[12px] ${
                      roomChanged ? 'font-semibold text-success' : 'text-ink'
                    }`}
                  >
                    {entry.room_name.toLowerCase().startsWith('lab')
                      ? entry.room_name
                      : `Room ${entry.room_name}`}
                  </span>
                  {showOriginal && roomChanged && (
                    <div className="font-mono text-[10px] text-muted line-through">
                      was {entry.original_room_name}
                    </div>
                  )}
                </td>
                <td className={`px-4 ${compact ? 'py-2.5' : 'py-3'} whitespace-nowrap`}>
                  <Badge variant={st.badge}>
                    <StatusDot status={entry.status} />
                    {st.label}
                  </Badge>
                </td>
                {!compact && (
                  <td className="px-4 py-3 text-[12px] text-muted max-w-[320px]">
                    {entry.modification_reason ? (
                      <div className="flex items-start gap-1.5">
                        <Info className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                        <span className="text-ink/80 leading-snug line-clamp-2">
                          {entry.modification_reason}
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-400">Baseline schedule</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TimetableLegend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-surface border border-line" />
        Original Schedule
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-warning-soft border border-warning" />
        Affected Lecture
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-success-soft border border-success" />
        Successfully Rescheduled
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-2.5 h-2.5 rounded-sm bg-danger-soft border border-danger" />
        Unresolved Disruption
      </span>
    </div>
  );
}
