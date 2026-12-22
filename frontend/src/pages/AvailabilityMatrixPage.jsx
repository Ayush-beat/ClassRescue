import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import { api } from '../api';
import { Badge } from '../components/Badge';

const CELL_STYLES = {
  free: 'bg-success-soft border-emerald-200 text-success hover:bg-emerald-100',
  unavailable: 'bg-danger-soft border-red-200 text-danger hover:bg-red-100',
  unspecified: 'bg-surface border-line text-muted hover:bg-canvas hover:border-slate-300',
  assigned: 'bg-[#EEF2F6] border-slate-300 text-navy cursor-not-allowed',
  blocked: 'bg-warning-soft border-amber-300 text-amber-800 cursor-not-allowed',
};

const NEXT_STATE = {
  unspecified: 'free',
  free: 'unavailable',
  unavailable: 'unspecified',
};

export function AvailabilityMatrixPage({ onDataUpdated }) {
  const [matrix, setMatrix] = useState({ slots: [], resources: [] });
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'faculty' | 'classroom' | 'lab'
  const [busyCell, setBusyCell] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadMatrix = useCallback(async () => {
    try {
      const data = await api.getAvailabilityMatrix();
      setMatrix(data);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMatrix();
  }, [loadMatrix]);

  const handleToggle = async (res, slot) => {
    const key = `${slot.start_time}-${slot.end_time}`;
    const cell = res.cells[key];
    if (!cell || cell.state === 'assigned' || cell.locked) return;

    const next = NEXT_STATE[cell.state] || 'free';
    const cellId = `${res.id}:${key}`;
    setBusyCell(cellId);
    setError('');
    setSuccess('');

    try {
      await api.setAvailabilitySlot({
        resource_type: res.resource_type === 'faculty' ? 'faculty' : res.resource_type === 'lab' ? 'lab' : 'room',
        resource_name: res.name,
        start_time: slot.start_time,
        end_time: slot.end_time,
        state: next,
      });
      setSuccess(`Updated ${res.name} (${slot.label}) → ${next}.`);
      setTimeout(() => setSuccess(''), 2500);
      await loadMatrix();
      await onDataUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyCell(null);
    }
  };

  const filteredResources = matrix.resources.filter((r) => {
    if (filterType === 'all') return true;
    return r.resource_type === filterType;
  });

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-line bg-surface shadow-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-line bg-canvas p-0.5 text-[12px]">
          {[
            { id: 'all', label: 'All Resources' },
            { id: 'faculty', label: 'Faculty' },
            { id: 'classroom', label: 'Classrooms' },
            { id: 'lab', label: 'Laboratories' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setFilterType(t.id)}
              className={`px-3 py-1 rounded font-medium transition-colors ${
                filterType === t.id ? 'bg-white text-royal shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-muted">
          <Info className="w-3.5 h-3.5 text-royal shrink-0" />
          <span>Click any unlocked cell to cycle: Unspecified → Free → Unavailable.</span>
        </div>
      </div>

      {success && (
        <div className="rounded-md border border-emerald-200 bg-success-soft px-4 py-2 text-[12px] text-success flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{success}</span>
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-danger-soft px-4 py-2 text-[12px] text-danger flex items-center gap-2">
          <XCircle className="w-4 h-4" />
          <span>{error}</span>
        </div>
      )}

      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-[12px] text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-royal" /> Loading availability matrix...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-canvas/80 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5 text-left w-[240px] border-r border-line">Resource</th>
                  {matrix.slots.map((slot) => (
                    <th key={slot.start_time} className="px-3 py-2.5 text-center border-r border-line last:border-r-0">
                      <div className="font-mono text-navy">{slot.label}</div>
                      <div className="font-mono text-[10px] font-normal text-muted">{slot.start_time}–{slot.end_time}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredResources.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 border-r border-line bg-canvas/20">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[13px] text-navy">
                          {r.resource_type === 'classroom' ? `Room ${r.name}` : r.name}
                        </span>
                        <Badge variant={r.resource_type === 'lab' ? 'blue' : 'neutral'} className="capitalize">
                          {r.resource_type}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted truncate mt-0.5">{r.meta}</div>
                    </td>
                    {matrix.slots.map((slot) => {
                      const key = `${slot.start_time}-${slot.end_time}`;
                      const cell = r.cells[key] || { state: 'unspecified', detail: '' };
                      const cellId = `${r.id}:${key}`;
                      const isBusy = busyCell === cellId;
                      const isDisabled = cell.state === 'assigned' || cell.locked || isBusy;

                      return (
                        <td key={key} className="p-2 border-r border-line last:border-r-0">
                          <button
                            type="button"
                            disabled={isDisabled}
                            onClick={() => handleToggle(r, slot)}
                            title={cell.detail}
                            className={`w-full min-h-[54px] rounded border px-2.5 py-2 text-center transition-colors flex flex-col items-center justify-center gap-0.5 ${
                              CELL_STYLES[cell.state] || CELL_STYLES.unspecified
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <>
                                <span className="text-[11px] font-semibold capitalize">
                                  {cell.state === 'unspecified' ? 'Not Listed' : cell.state}
                                </span>
                                <span className="text-[10px] leading-tight opacity-85 truncate max-w-[160px]">
                                  {cell.detail}
                                </span>
                              </>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 py-2.5 border-t border-line bg-canvas/50 flex flex-wrap items-center gap-4 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-success-soft border border-emerald-300" />
            Explicitly Free (schedulable)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-danger-soft border border-red-300" />
            Unavailable (blocked)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#EEF2F6] border border-slate-300" />
            Assigned Lecture (locked)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-warning-soft border border-amber-300" />
            Active Disruption Block
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-surface border border-line" />
            Not Listed (never assumed free)
          </span>
        </div>
      </section>
    </div>
  );
}
