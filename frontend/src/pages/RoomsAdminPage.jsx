import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { Badge, StatusDot } from '../components/Badge';

const STATUS_META = {
  active: { label: 'Available', variant: 'success', dot: 'available' },
  unavailable: { label: 'Unavailable', variant: 'danger', dot: 'unavailable' },
  maintenance: { label: 'Maintenance', variant: 'warning', dot: 'busy' },
};

const EQUIP_META = {
  operational: { label: 'Operational', variant: 'success' },
  partial_outage: { label: 'Partial Outage', variant: 'warning' },
  outage: { label: 'System Outage', variant: 'danger' },
};

export function RoomsAdminPage({ mode = 'classroom', onDataUpdated }) {
  const isLab = mode === 'lab';
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({
    name: '',
    capacity: '',
    room_subtype: '',
    availability_status: 'active',
    status_note: '',
    equipment_status: 'operational',
    equipment_notes: '',
  });

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminRooms(mode);
      setRooms(data);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const showSuccess = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3000);
  };

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      capacity: '',
      room_subtype: isLab ? 'Computer Lab' : 'Lecture Hall',
      availability_status: 'active',
      status_note: '',
      equipment_status: 'operational',
      equipment_notes: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      name: r.name,
      capacity: r.capacity ?? '',
      room_subtype: r.room_subtype || '',
      availability_status: r.availability_status || 'active',
      status_note: r.status_note || '',
      equipment_status: r.equipment_status || 'operational',
      equipment_notes: r.equipment_notes || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError(isLab ? 'Laboratory name is required.' : 'Room number/name is required.');
      return;
    }
    const capVal = form.capacity === '' ? null : Number(form.capacity);
    if (capVal !== null && (!Number.isFinite(capVal) || capVal <= 0)) {
      setFormError('Capacity must be a positive number.');
      return;
    }

    setSaving(true);
    setFormError('');
    const payload = {
      name: form.name.trim(),
      room_type: mode,
      capacity: capVal,
      room_subtype: form.room_subtype.trim() || null,
      availability_status: form.availability_status,
      status_note: form.status_note.trim() || null,
      equipment_status: isLab ? form.equipment_status : 'operational',
      equipment_notes: form.equipment_notes.trim() || null,
    };

    try {
      if (editing) {
        await api.updateRoom(editing.id, payload);
        showSuccess(`Updated ${payload.name}.`);
      } else {
        await api.createRoom(payload);
        showSuccess(`Added ${payload.name}. Declare free periods in Availability Management so AI Rescue Center can schedule it.`);
      }
      setModalOpen(false);
      await loadRooms();
      await onDataUpdated?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (r) => {
    const isBlocked = r.availability_status !== 'active' || r.equipment_status === 'outage';
    try {
      const payload = isBlocked
        ? { availability_status: 'active', equipment_status: 'operational', status_note: '' }
        : isLab
          ? { availability_status: 'unavailable', equipment_status: 'outage', status_note: 'Laboratory outage recorded' }
          : { availability_status: 'unavailable', status_note: 'Marked unavailable' };
      await api.updateRoom(r.id, payload);
      showSuccess(`${r.name} marked as ${isBlocked ? 'available' : 'unavailable'}.`);
      await loadRooms();
      await onDataUpdated?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (r) => {
    setError('');
    try {
      await api.deleteRoom(r.id);
      showSuccess(`Removed ${r.name}.`);
      await loadRooms();
      await onDataUpdated?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const filtered = useMemo(() => {
    return rooms.filter((r) => {
      if (statusFilter !== 'all' && r.availability_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !r.name.toLowerCase().includes(q) &&
          !(r.room_subtype || '').toLowerCase().includes(q) &&
          !(r.equipment_notes || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [rooms, statusFilter, search]);

  return (
    <div className="space-y-4">
      {success && (
        <div className="rounded-md border border-emerald-200 bg-success-soft px-4 py-2.5 text-[12px] text-success flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-danger-soft px-4 py-2.5 text-[12px] text-danger flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLab && (
        <div className="rounded-md border border-blue-200 bg-[#F0F4FF] px-4 py-2.5 text-[12px] text-navy flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-royal shrink-0" />
          <span>
            Practical sessions can only be allocated to laboratories with operational or partial status. Laboratories marked with a <strong>System Outage</strong> or <strong>Unavailable</strong> are blocked inside the deterministic scheduling engine.
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-surface border border-line rounded-md shadow-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isLab ? 'Search lab name, type, equipment...' : 'Search room number, type...'}
              className="w-full h-9 pl-8 pr-3 rounded-md border border-line bg-canvas/40 text-[12px] focus:outline-none focus:bg-white focus:border-royal"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-line bg-white text-[12px]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Available</option>
            <option value="unavailable">Unavailable</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </div>

        <button
          onClick={openAdd}
          className="h-9 px-3.5 rounded-md bg-royal text-white text-[12px] font-medium hover:bg-royal-hover inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> Add {isLab ? 'Laboratory' : 'Classroom'}
        </button>
      </div>

      {/* Table */}
      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-[12px] text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-royal" /> Loading {isLab ? 'laboratories' : 'classrooms'}...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-muted">
            No {isLab ? 'laboratories' : 'classrooms'} match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-canvas/80 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5">{isLab ? 'Laboratory' : 'Room'}</th>
                  <th className="px-4 py-2.5">Type &amp; Capacity</th>
                  {isLab && <th className="px-4 py-2.5">Equipment Status</th>}
                  <th className="px-4 py-2.5">Declared Free Windows</th>
                  <th className="px-4 py-2.5">Assigned Schedule</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((r) => {
                  const st = STATUS_META[r.availability_status] || STATUS_META.active;
                  const eq = EQUIP_META[r.equipment_status] || EQUIP_META.operational;
                  const isBlocked = r.availability_status !== 'active' || r.equipment_status === 'outage';
                  return (
                    <tr key={r.id} className="hover:bg-canvas/50">
                      <td className="px-4 py-3 font-mono font-semibold text-navy">
                        {isLab ? r.name : `Room ${r.name}`}
                      </td>
                      <td className="px-4 py-3 text-[12px]">
                        <div className="text-ink font-medium">{r.room_subtype || (isLab ? 'Laboratory' : 'Classroom')}</div>
                        <div className="font-mono text-[11px] text-muted">
                          {r.capacity ? `Capacity: ${r.capacity}` : 'Capacity not specified'}
                        </div>
                      </td>
                      {isLab && (
                        <td className="px-4 py-3 text-[12px]">
                          <Badge variant={eq.variant}>
                            <Wrench className="w-3 h-3" /> {eq.label}
                          </Badge>
                          {r.equipment_notes && (
                            <div className="text-[11px] text-muted mt-0.5 max-w-[200px] truncate">{r.equipment_notes}</div>
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {r.free_windows?.length > 0 ? (
                          <span className="text-success">{r.free_windows.map((w) => w.slot_label).join(', ')}</span>
                        ) : (
                          <span className="text-muted font-sans">None listed</span>
                        )}
                        {r.unavailable_windows?.length > 0 && (
                          <div className="text-danger mt-0.5">
                            Unavail: {r.unavailable_windows.map((w) => w.slot_label).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[12px]">
                        {r.assigned_lectures?.length > 0 ? (
                          <div className="space-y-0.5">
                            {r.assigned_lectures.map((l) => (
                              <div key={l.entry_code}>
                                <span className="font-mono text-[11px] text-navy">{l.slot_compact}</span>{' '}
                                {l.class_name} {l.subject} <span className="text-muted">({l.faculty_name})</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={st.variant}>
                          <StatusDot status={st.dot} />
                          {st.label}
                        </Badge>
                        {r.status_note && (
                          <div className="text-[10px] text-muted mt-0.5 max-w-[150px] truncate">{r.status_note}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleToggleAvailability(r)}
                            title={isBlocked ? 'Restore availability' : isLab ? 'Record lab outage' : 'Mark unavailable'}
                            className={`p-1.5 rounded border border-line text-muted ${
                              isBlocked ? 'hover:text-success hover:bg-success-soft' : 'hover:text-danger hover:bg-danger-soft'
                            }`}
                          >
                            {isBlocked ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={() => openEdit(r)}
                            title="Edit"
                            className="p-1.5 rounded border border-line text-muted hover:text-royal hover:bg-canvas"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(r)}
                            title="Delete"
                            className="p-1.5 rounded border border-line text-muted hover:text-danger hover:bg-danger-soft"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4">
          <div className="bg-surface border border-line rounded-md shadow-pop w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-navy">
                {editing
                  ? `Edit ${isLab ? 'Laboratory' : 'Classroom'} — ${editing.name}`
                  : `Add ${isLab ? 'Laboratory' : 'Classroom'}`}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-muted hover:text-ink">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-ink mb-1">
                    {isLab ? 'Laboratory Name *' : 'Room Number *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={isLab ? 'e.g. Lab 3' : 'e.g. 304'}
                    className="w-full h-9 px-3 rounded-md border border-line font-mono focus:outline-none focus:border-royal"
                  />
                </div>
                <div>
                  <label className="block font-medium text-ink mb-1">Capacity (optional)</label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                    placeholder={isLab ? 'e.g. 30' : 'e.g. 60'}
                    className="w-full h-9 px-3 rounded-md border border-line font-mono focus:outline-none focus:border-royal"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-ink mb-1">
                  {isLab ? 'Laboratory Type' : 'Classroom Type'}
                </label>
                <input
                  type="text"
                  value={form.room_subtype}
                  onChange={(e) => setForm({ ...form, room_subtype: e.target.value })}
                  placeholder={isLab ? 'e.g. DBMS / Computer Lab' : 'e.g. Lecture Hall / Seminar Room'}
                  className="w-full h-9 px-3 rounded-md border border-line focus:outline-none focus:border-royal"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-ink mb-1">Availability Status</label>
                  <select
                    value={form.availability_status}
                    onChange={(e) => setForm({ ...form, availability_status: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-md border border-line bg-white"
                  >
                    <option value="active">Available</option>
                    <option value="unavailable">Unavailable</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-ink mb-1">Status Note</label>
                  <input
                    type="text"
                    value={form.status_note}
                    onChange={(e) => setForm({ ...form, status_note: e.target.value })}
                    placeholder="e.g. Exam duty"
                    className="w-full h-9 px-3 rounded-md border border-line"
                  />
                </div>
              </div>

              {isLab && (
                <div className="pt-2 border-t border-line space-y-3">
                  <div>
                    <label className="block font-medium text-ink mb-1">Equipment Status</label>
                    <select
                      value={form.equipment_status}
                      onChange={(e) => setForm({ ...form, equipment_status: e.target.value })}
                      className="w-full h-9 px-2.5 rounded-md border border-line bg-white"
                    >
                      <option value="operational">Operational (all systems working)</option>
                      <option value="partial_outage">Partial Outage (limited PCs usable)</option>
                      <option value="outage">System Outage (blocks scheduling)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-ink mb-1">Equipment / Outage Notes</label>
                    <input
                      type="text"
                      value={form.equipment_notes}
                      onChange={(e) => setForm({ ...form, equipment_notes: e.target.value })}
                      placeholder="e.g. 28 PCs working, projector operational"
                      className="w-full h-9 px-3 rounded-md border border-line"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div className="rounded border border-red-200 bg-danger-soft px-3 py-2 text-[11px] text-danger">
                  {formError}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-3.5 rounded-md border border-line text-ink hover:bg-canvas"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-md bg-royal text-white font-medium hover:bg-royal-hover disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : `Add ${isLab ? 'Laboratory' : 'Classroom'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
