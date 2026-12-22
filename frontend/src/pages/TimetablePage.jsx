import { useMemo, useState } from 'react';
import {
  ArrowRight,
  FlaskConical,
  LayoutGrid,
  List,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import { Badge } from '../components/Badge';
import { TimetableLegend, TimetableTable } from '../components/TimetableGrid';

const STATUS_CARD_BORDER = {
  original: 'border-line border-l-slate-300 bg-surface',
  affected: 'border-amber-200 border-l-warning bg-warning-soft/70',
  rescheduled: 'border-emerald-200 border-l-success bg-success-soft/60',
  unresolved: 'border-red-200 border-l-danger bg-danger-soft/70',
};

export function TimetablePage({
  timetable,
  stats,
  onUndo,
  undoLoading,
  onNavigate,
}) {
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  const [groupBy, setGroupBy] = useState('class'); // 'class' | 'faculty' | 'room'
  const [classFilter, setClassFilter] = useState('all');
  const [facultyFilter, setFacultyFilter] = useState('all');
  const [roomFilter, setRoomFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showOriginal, setShowOriginal] = useState(true);
  const [selectedEntry, setSelectedEntry] = useState(null);

  const classes = useMemo(
    () => [...new Set(timetable.map((e) => e.class_name))].sort(),
    [timetable]
  );
  const faculties = useMemo(
    () => [...new Set(timetable.map((e) => e.faculty_name))].sort(),
    [timetable]
  );
  const rooms = useMemo(
    () => [...new Set(timetable.map((e) => e.room_name))].sort(),
    [timetable]
  );

  const filtered = useMemo(() => {
    return timetable.filter((e) => {
      if (classFilter !== 'all' && e.class_name !== classFilter) return false;
      if (facultyFilter !== 'all' && e.faculty_name !== facultyFilter) return false;
      if (roomFilter !== 'all' && e.room_name !== roomFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !e.class_name.toLowerCase().includes(q) &&
          !e.subject.toLowerCase().includes(q) &&
          !e.faculty_name.toLowerCase().includes(q) &&
          !e.room_name.toLowerCase().includes(q) &&
          !e.entry_code.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [timetable, classFilter, facultyFilter, roomFilter, search]);

  const timeSlots = useMemo(() => {
    const map = new Map();
    timetable.forEach((e) => {
      const key = `${e.start_time}-${e.end_time}`;
      if (!map.has(key)) {
        map.set(key, { key, start: e.start_time, end: e.end_time, label: e.slot_label });
      }
    });
    return [...map.values()].sort((a, b) => a.start.localeCompare(b.start));
  }, [timetable]);

  const columns = useMemo(() => {
    const field =
      groupBy === 'class' ? 'class_name' : groupBy === 'faculty' ? 'faculty_name' : 'room_name';
    return [...new Set(filtered.map((e) => e[field]))].sort();
  }, [filtered, groupBy]);

  const modifiedCount = timetable.filter((e) => e.is_modified).length;
  const hasFilters =
    classFilter !== 'all' || facultyFilter !== 'all' || roomFilter !== 'all' || search.trim();

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-surface border border-line rounded-md shadow-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-line bg-canvas p-0.5">
              <button
                onClick={() => setViewMode('grid')}
                className={`px-2.5 py-1 rounded text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'grid' ? 'bg-white text-navy shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" /> Matrix Grid
              </button>
              <button
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === 'table' ? 'bg-white text-navy shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <List className="w-3.5 h-3.5" /> List View
              </button>
            </div>

            {viewMode === 'grid' && (
              <div className="inline-flex rounded-md border border-line bg-canvas p-0.5 text-[12px]">
                {[
                  { id: 'class', label: 'By Class' },
                  { id: 'faculty', label: 'By Faculty' },
                  { id: 'room', label: 'By Room' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setGroupBy(opt.id)}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      groupBy === opt.id ? 'bg-white text-royal shadow-sm' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <label className="inline-flex items-center gap-1.5 text-[12px] text-ink/80 ml-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOriginal}
                onChange={(e) => setShowOriginal(e.target.checked)}
                className="rounded border-line text-royal focus:ring-royal"
              />
              Show original diff
            </label>
          </div>

          <div className="flex items-center gap-2">
            {modifiedCount > 0 && (
              <Badge variant="success" mono>
                {modifiedCount} modified
              </Badge>
            )}
            {stats?.current_version > 1 && (
              <button
                onClick={onUndo}
                disabled={undoLoading}
                className="px-2.5 py-1.5 rounded-md border border-line bg-surface text-[12px] font-medium text-ink hover:bg-canvas inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Undo2 className="w-3.5 h-3.5 text-muted" />
                Undo Last Change
              </button>
            )}
            <button
              onClick={() => onNavigate('rescue')}
              className="px-3 py-1.5 rounded-md bg-royal text-white text-[12px] font-medium hover:bg-royal-hover inline-flex items-center gap-1.5"
            >
              Report Disruption
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search subject, faculty, class, room..."
              className="w-full h-9 pl-8 pr-3 rounded-md border border-line bg-canvas/40 text-[12px] text-ink placeholder:text-muted focus:outline-none focus:bg-white focus:border-royal"
            />
          </div>

          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
            className="h-9 px-2.5 rounded-md border border-line bg-surface text-[12px] text-ink focus:outline-none focus:border-royal"
          >
            <option value="all">All Classes</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={facultyFilter}
            onChange={(e) => setFacultyFilter(e.target.value)}
            aria-label="Filter by faculty"
            className="h-9 px-2.5 rounded-md border border-line bg-surface text-[12px] text-ink focus:outline-none focus:border-royal"
          >
            <option value="all">All Faculty</option>
            {faculties.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              aria-label="Filter by room"
              className="flex-1 h-9 px-2.5 rounded-md border border-line bg-surface text-[12px] text-ink focus:outline-none focus:border-royal"
            >
              <option value="all">All Rooms / Labs</option>
              {rooms.map((r) => (
                <option key={r} value={r}>
                  {r.toLowerCase().startsWith('lab') ? r : `Room ${r}`}
                </option>
              ))}
            </select>
            {hasFilters && (
              <button
                onClick={() => {
                  setClassFilter('all');
                  setFacultyFilter('all');
                  setRoomFilter('all');
                  setSearch('');
                }}
                className="h-9 px-2.5 rounded-md border border-line text-muted hover:text-ink hover:bg-canvas"
                title="Clear filters"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Grid / Table */}
      <div className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        {viewMode === 'table' ? (
          <TimetableTable
            entries={filtered}
            showOriginal={showOriginal}
            onSelectEntry={(entry) => setSelectedEntry(entry)}
          />
        ) : (
          <div className="overflow-x-auto">
            {columns.length === 0 ? (
              <div className="px-6 py-10 text-center text-[13px] text-muted">
                No timetable entries match the current filters.
              </div>
            ) : (
              <table className="w-full border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-canvas/80 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <th className="px-4 py-2.5 text-left w-[150px] border-r border-line">Time Slot</th>
                    {columns.map((col) => (
                      <th key={col} className="px-4 py-2.5 text-left border-r border-line last:border-r-0">
                        <span className="font-mono text-navy">
                          {groupBy === 'room' && !col.toLowerCase().startsWith('lab')
                            ? `Room ${col}`
                            : col}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {timeSlots.map((slot) => (
                    <tr key={slot.key}>
                      <td className="px-4 py-3.5 align-top bg-canvas/30 border-r border-line whitespace-nowrap">
                        <div className="font-mono text-[12px] font-semibold text-navy tabular-nums">
                          {slot.label}
                        </div>
                        <div className="font-mono text-[10px] text-muted mt-0.5">
                          {slot.start}–{slot.end}
                        </div>
                      </td>
                      {columns.map((col) => {
                        const field =
                          groupBy === 'class'
                            ? 'class_name'
                            : groupBy === 'faculty'
                              ? 'faculty_name'
                              : 'room_name';
                        const cellEntries = filtered.filter(
                          (e) =>
                            e.start_time === slot.start &&
                            e.end_time === slot.end &&
                            e[field] === col
                        );
                        return (
                          <td
                            key={col}
                            className="p-2.5 align-top border-r border-line last:border-r-0 min-w-[200px]"
                          >
                            {cellEntries.length === 0 ? (
                              <div className="h-full min-h-[76px] rounded border border-dashed border-line/80 flex items-center justify-center text-[11px] text-slate-300">
                                —
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {cellEntries.map((entry) => {
                                  const facChanged = entry.faculty_name !== entry.original_faculty_name;
                                  const roomChanged = entry.room_name !== entry.original_room_name;
                                  const timeChanged =
                                    entry.start_time !== entry.original_start_time ||
                                    entry.end_time !== entry.original_end_time;
                                  return (
                                    <button
                                      key={entry.entry_code}
                                      onClick={() => setSelectedEntry(entry)}
                                      className={`w-full text-left rounded-md border border-l-[3px] p-3 transition hover:shadow-sm ${
                                        STATUS_CARD_BORDER[entry.status] || STATUS_CARD_BORDER.original
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2 mb-1">
                                        <div className="font-semibold text-[13px] text-navy leading-tight">
                                          {entry.subject}
                                        </div>
                                        {entry.is_lab && (
                                          <FlaskConical className="w-3.5 h-3.5 text-royal shrink-0" />
                                        )}
                                      </div>

                                      <div className="text-[12px] text-ink/90 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <span className="font-mono text-[11px] font-medium bg-canvas px-1.5 py-0.5 rounded border border-line">
                                          {entry.class_name}
                                        </span>
                                        <span className={facChanged ? 'font-semibold text-success' : ''}>
                                          {entry.faculty_name}
                                        </span>
                                        <span className="text-muted">·</span>
                                        <span className={`font-mono text-[11px] ${roomChanged ? 'font-semibold text-success' : 'text-muted'}`}>
                                          {entry.room_name.toLowerCase().startsWith('lab')
                                            ? entry.room_name
                                            : `Rm ${entry.room_name}`}
                                        </span>
                                      </div>

                                      {showOriginal && entry.is_modified && (
                                        <div className="mt-2 pt-1.5 border-t border-emerald-200/70 text-[10px] font-mono text-success space-y-0.5">
                                          {facChanged && (
                                            <div>
                                              Faculty: <span className="line-through text-muted">{entry.original_faculty_name}</span> → {entry.faculty_name}
                                            </div>
                                          )}
                                          {roomChanged && (
                                            <div>
                                              Room: <span className="line-through text-muted">{entry.original_room_name}</span> → {entry.room_name}
                                            </div>
                                          )}
                                          {timeChanged && (
                                            <div>
                                              Time: <span className="line-through text-muted">{entry.original_slot_label}</span> → {entry.slot_label}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        <div className="px-4 py-2.5 border-t border-line bg-canvas/50 flex flex-wrap items-center justify-between gap-2">
          <TimetableLegend />
          <span className="text-[11px] text-muted">
            Click any entry to inspect original assignment and modification rationale.
          </span>
        </div>
      </div>

      {/* Selected Entry Inspector Drawer/Panel */}
      {selectedEntry && (
        <div className="bg-surface border border-line rounded-md shadow-pop p-4">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted">{selectedEntry.entry_code}</span>
                <h3 className="text-[14px] font-semibold text-navy">
                  {selectedEntry.class_name} — {selectedEntry.subject}
                </h3>
                <Badge variant={selectedEntry.status === 'rescheduled' ? 'success' : 'neutral'}>
                  {selectedEntry.status}
                </Badge>
              </div>
              <p className="text-[12px] text-muted mt-0.5">
                {selectedEntry.is_lab ? 'Laboratory practical session (requires lab)' : 'Classroom theory lecture'}
              </p>
            </div>
            <button
              onClick={() => setSelectedEntry(null)}
              className="p-1 rounded hover:bg-canvas text-muted"
              aria-label="Close details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
            <div className="rounded border border-line bg-canvas/50 p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                Original Baseline Assignment
              </div>
              <div className="font-mono space-y-1 text-ink">
                <div>Time: {selectedEntry.original_slot_label}</div>
                <div>Faculty: {selectedEntry.original_faculty_name}</div>
                <div>Room: {selectedEntry.original_room_name}</div>
              </div>
            </div>
            <div
              className={`rounded border p-3 ${
                selectedEntry.is_modified
                  ? 'border-emerald-200 bg-success-soft/50'
                  : 'border-line bg-canvas/50'
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                Current Committed Assignment
              </div>
              <div className="font-mono space-y-1 text-ink">
                <div>Time: {selectedEntry.slot_label}</div>
                <div>Faculty: {selectedEntry.faculty_name}</div>
                <div>Room: {selectedEntry.room_name}</div>
              </div>
            </div>
          </div>

          {selectedEntry.modification_reason && (
            <div className="mt-3 rounded border border-emerald-200 bg-success-soft/40 p-3 text-[12px] text-ink">
              <span className="font-semibold text-success">Modification Reason: </span>
              {selectedEntry.modification_reason}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
