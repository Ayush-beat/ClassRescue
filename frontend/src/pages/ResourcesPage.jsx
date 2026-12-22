import { useState } from 'react';
import { FlaskConical, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import { Badge, StatusDot } from '../components/Badge';

export function ResourcesPage({ resources, onDataUpdated }) {
  const [tab, setTab] = useState('faculty'); // 'faculty' | 'rooms' | 'labs'
  const [newWindow, setNewWindow] = useState({
    resource_type: 'faculty',
    resource_name: '',
    start_time: '12:00',
    end_time: '13:00',
    note: '',
  });
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // Natural-language query state
  const [queryText, setQueryText] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryResult, setQueryResult] = useState(null);
  const [queryError, setQueryError] = useState('');

  const handleAddWindow = async (e) => {
    e.preventDefault();
    setAdding(true);
    setAddError('');
    try {
      await api.addAvailability(newWindow);
      setNewWindow((prev) => ({ ...prev, note: '' }));
      await onDataUpdated?.();
    } catch (err) {
      setAddError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteWindow = async (id) => {
    try {
      await api.deleteAvailability(id);
      await onDataUpdated?.();
    } catch (err) {
      setAddError(err.message);
    }
  };

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!queryText.trim()) return;
    setQueryLoading(true);
    setQueryError('');
    setQueryResult(null);
    try {
      const res = await api.askQuery(queryText.trim());
      setQueryResult(res);
    } catch (err) {
      setQueryError(err.message);
    } finally {
      setQueryLoading(false);
    }
  };

  const nameOptions =
    newWindow.resource_type === 'faculty'
      ? (resources?.faculty || []).map((f) => f.name)
      : newWindow.resource_type === 'lab'
        ? (resources?.labs || []).map((r) => r.name)
        : (resources?.rooms || []).map((r) => r.name);

  const selectedName = nameOptions.includes(newWindow.resource_name)
    ? newWindow.resource_name
    : nameOptions[0] || '';

  return (
    <div className="space-y-5">
      {/* Grounded Natural-Language Resource Query */}
      <section className="bg-surface border border-line rounded-md shadow-card p-4">
        <div className="text-[13px] font-semibold text-navy mb-1">
          Ask Schedule &amp; Availability Query (Gemini)
        </div>
        <p className="text-[12px] text-muted mb-2.5">
          Answers are strictly grounded in live database assignments and explicitly declared free windows.
        </p>
        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Which teachers are free after 12? Is Lab 1 available?"
              className="w-full h-9 pl-8 pr-3 rounded-md border border-line bg-canvas/40 text-[12px] text-ink focus:outline-none focus:bg-white focus:border-royal"
            />
          </div>
          <button
            type="submit"
            disabled={queryLoading || !queryText.trim()}
            className="h-9 px-4 rounded-md bg-navy text-white text-[12px] font-medium hover:bg-navy/90 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
          >
            {queryLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Ask Schedule
          </button>
        </form>
        {queryError && (
          <div className="mt-2.5 text-[12px] text-danger bg-danger-soft border border-red-200 rounded px-3 py-2">
            {queryError}
          </div>
        )}
        {queryResult && (
          <div className="mt-2.5 text-[12px] text-ink bg-canvas border border-line rounded px-3 py-2.5 whitespace-pre-line">
            {queryResult.answer}
          </div>
        )}
      </section>

      {/* Tabs & Tables */}
      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-line bg-canvas p-0.5 text-[12px]">
            {[
              { id: 'faculty', label: `Faculty (${resources?.faculty?.length || 0})` },
              { id: 'rooms', label: `Classrooms (${resources?.rooms?.length || 0})` },
              { id: 'labs', label: `Laboratories (${resources?.labs?.length || 0})` },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`px-3 py-1 rounded font-medium transition-colors ${
                  tab === t.id ? 'bg-white text-royal shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-muted">
            Only explicitly listed free periods are treated as available.
          </span>
        </div>

        <div className="overflow-x-auto">
          {tab === 'faculty' && (
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-canvas/80 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5">Faculty Name</th>
                  <th className="px-4 py-2.5">Declared Free Windows</th>
                  <th className="px-4 py-2.5">Assigned Lectures</th>
                  <th className="px-4 py-2.5">Blocked (Disruptions)</th>
                  <th className="px-4 py-2.5">Remaining Free</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(resources?.faculty || []).map((f) => (
                  <tr key={f.name} className="hover:bg-canvas/50">
                    <td className="px-4 py-3 font-medium text-navy">
                      <div>{f.name}</div>
                      <div className="text-[11px] text-muted font-normal">{f.department}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {f.declared_free_windows.length > 0 ? (
                        f.declared_free_windows.join(', ')
                      ) : (
                        <span className="text-muted font-sans">None listed</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {f.assigned_entries.length === 0 ? (
                        <span className="text-[12px] text-muted">Unassigned</span>
                      ) : (
                        <div className="space-y-1">
                          {f.assigned_entries.map((e) => (
                            <div key={e.entry_code} className="text-[12px]">
                              <span className="font-mono text-[11px] text-navy">{e.slot_compact}</span>{' '}
                              {e.class_name} {e.subject}{' '}
                              <span className="text-muted font-mono text-[11px]">({e.room_name})</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {f.blocked_windows.length > 0 ? (
                        <span className="text-danger">{f.blocked_windows.join(', ')}</span>
                      ) : (
                        <span className="text-muted font-sans">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {f.effective_free_windows.length > 0 ? (
                        <span className="text-success font-medium">{f.effective_free_windows.join(', ')}</span>
                      ) : (
                        <span className="text-muted font-sans">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          f.status === 'available'
                            ? 'success'
                            : f.status === 'unavailable'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        <StatusDot status={f.status} />
                        {f.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {(tab === 'rooms' || tab === 'labs') && (
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-canvas/80 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5">{tab === 'labs' ? 'Laboratory' : 'Room'}</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Declared Free Windows</th>
                  <th className="px-4 py-2.5">Assigned Sessions</th>
                  <th className="px-4 py-2.5">Blocked (Disruptions)</th>
                  <th className="px-4 py-2.5">Remaining Free</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(tab === 'labs' ? resources?.labs : resources?.rooms || []).map((r) => (
                  <tr key={r.name} className="hover:bg-canvas/50">
                    <td className="px-4 py-3 font-mono font-semibold text-navy">
                      {r.room_type === 'lab' ? r.name : `Room ${r.name}`}
                    </td>
                    <td className="px-4 py-3">
                      {r.room_type === 'lab' ? (
                        <Badge variant="blue">
                          <FlaskConical className="w-3 h-3" /> Laboratory
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Classroom</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {r.declared_free_windows.length > 0 ? (
                        r.declared_free_windows.join(', ')
                      ) : (
                        <span className="text-muted font-sans">None listed</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.assigned_entries.length === 0 ? (
                        <span className="text-[12px] text-muted">Unassigned</span>
                      ) : (
                        <div className="space-y-1">
                          {r.assigned_entries.map((e) => (
                            <div key={e.entry_code} className="text-[12px]">
                              <span className="font-mono text-[11px] text-navy">{e.slot_compact}</span>{' '}
                              {e.class_name} {e.subject}{' '}
                              <span className="text-muted">({e.faculty_name})</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {r.blocked_windows.length > 0 ? (
                        <span className="text-danger">{r.blocked_windows.join(', ')}</span>
                      ) : (
                        <span className="text-muted font-sans">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {r.effective_free_windows.length > 0 ? (
                        <span className="text-success font-medium">{r.effective_free_windows.join(', ')}</span>
                      ) : (
                        <span className="text-muted font-sans">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          r.status === 'available'
                            ? 'success'
                            : r.status === 'unavailable'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        <StatusDot status={r.status} />
                        {r.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Explicitly Declared Windows Editor */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setNewWindow((prev) => ({ ...prev, resource_name: selectedName }));
            api
              .addAvailability({ ...newWindow, resource_name: selectedName })
              .then(() => {
                setAddError('');
                setNewWindow((prev) => ({ ...prev, note: '' }));
                onDataUpdated?.();
              })
              .catch((err) => setAddError(err.message));
          }}
          className="bg-surface border border-line rounded-md shadow-card p-4 space-y-3"
        >
          <h3 className="text-[13px] font-semibold text-navy flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-royal" /> Add Declared Free Period
          </h3>
          <div className="space-y-2.5 text-[12px]">
            <div>
              <label className="block text-muted mb-1">Resource Type</label>
              <select
                value={newWindow.resource_type}
                onChange={(e) =>
                  setNewWindow((prev) => ({
                    ...prev,
                    resource_type: e.target.value,
                    resource_name: '',
                  }))
                }
                className="w-full h-9 px-2.5 rounded-md border border-line bg-white"
              >
                <option value="faculty">Faculty</option>
                <option value="room">Classroom</option>
                <option value="lab">Laboratory</option>
              </select>
            </div>
            <div>
              <label className="block text-muted mb-1">Resource</label>
              <select
                value={selectedName}
                onChange={(e) =>
                  setNewWindow((prev) => ({ ...prev, resource_name: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-md border border-line bg-white"
              >
                {nameOptions.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-muted mb-1">Start</label>
                <input
                  type="time"
                  value={newWindow.start_time}
                  onChange={(e) =>
                    setNewWindow((prev) => ({ ...prev, start_time: e.target.value }))
                  }
                  className="w-full h-9 px-2 rounded-md border border-line font-mono"
                />
              </div>
              <div>
                <label className="block text-muted mb-1">End</label>
                <input
                  type="time"
                  value={newWindow.end_time}
                  onChange={(e) =>
                    setNewWindow((prev) => ({ ...prev, end_time: e.target.value }))
                  }
                  className="w-full h-9 px-2 rounded-md border border-line font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-muted mb-1">Note (optional)</label>
              <input
                type="text"
                value={newWindow.note}
                onChange={(e) => setNewWindow((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="e.g. Confirmed by HOD"
                className="w-full h-9 px-2.5 rounded-md border border-line"
              />
            </div>
          </div>
          {addError && <div className="text-[11px] text-danger">{addError}</div>}
          <button
            type="submit"
            disabled={adding || !selectedName}
            className="w-full h-9 rounded-md bg-royal text-white text-[12px] font-medium hover:bg-royal-hover disabled:opacity-50"
          >
            Add Free Window
          </button>
        </form>

        <div className="lg:col-span-2 bg-surface border border-line rounded-md shadow-card overflow-hidden">
          <div className="px-4 py-3 border-b border-line">
            <h3 className="text-[13px] font-semibold text-navy">
              Explicit Availability Registry ({resources?.raw_availability?.length || 0})
            </h3>
          </div>
          <div className="divide-y divide-line text-[12px]">
            {(resources?.raw_availability || []).map((w) => (
              <div key={w.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={w.resource_type === 'lab' ? 'blue' : 'neutral'} className="capitalize">
                    {w.resource_type}
                  </Badge>
                  <span className="font-medium text-navy">{w.resource_name}</span>
                  <span className="font-mono text-[11px] text-success">{w.slot_label}</span>
                  {w.note && <span className="text-muted text-[11px]">· {w.note}</span>}
                </div>
                <button
                  onClick={() => handleDeleteWindow(w.id)}
                  className="p-1 text-muted hover:text-danger rounded"
                  title="Remove availability window"
                  aria-label="Remove availability window"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
