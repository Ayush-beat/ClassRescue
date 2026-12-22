import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserMinus,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { Badge, StatusDot } from '../components/Badge';

const EMPTY_FORM = {
  name: '',
  department: 'Computer Engineering',
  email: '',
  eligible_subjects_text: '',
  availability_status: 'active',
  status_note: '',
};

const STATUS_BADGE = {
  active: { label: 'Active', variant: 'success', dot: 'available' },
  on_leave: { label: 'On Leave', variant: 'danger', dot: 'unavailable' },
  unavailable: { label: 'Unavailable', variant: 'warning', dot: 'busy' },
};

export function FacultyAdminPage({ onDataUpdated }) {
  const [faculty, setFaculty] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [selected, setSelected] = useState(null);

  const loadFaculty = useCallback(async () => {
    try {
      const data = await api.getAdminFaculty();
      setFaculty(data);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFaculty();
  }, [loadFaculty]);

  const showSuccess = (msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3000);
  };

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (f) => {
    setEditing(f);
    setForm({
      name: f.name,
      department: f.department,
      email: f.email || '',
      eligible_subjects_text: (f.eligible_subjects || []).join(', '),
      availability_status: f.availability_status || 'active',
      status_note: f.status_note || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('Faculty name is required.');
      return;
    }
    setSaving(true);
    setFormError('');
    const payload = {
      name: form.name.trim(),
      department: form.department.trim() || 'Computer Engineering',
      email: form.email.trim() || null,
      eligible_subjects: form.eligible_subjects_text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      availability_status: form.availability_status,
      status_note: form.status_note.trim() || null,
    };
    try {
      if (editing) {
        await api.updateFaculty(editing.id, payload);
        showSuccess(`Updated faculty profile for ${payload.name}.`);
      } else {
        await api.createFaculty(payload);
        showSuccess(`Added faculty member ${payload.name}. Declare free slots in Availability Management so AI Rescue Center can schedule them.`);
      }
      setModalOpen(false);
      await loadFaculty();
      await onDataUpdated?.();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (f, nextStatus) => {
    setError('');
    try {
      await api.updateFaculty(f.id, {
        availability_status: nextStatus,
        status_note:
          nextStatus === 'active'
            ? ''
            : f.status_note || `Marked ${nextStatus.replace('_', ' ')} from Faculty Management`,
      });
      showSuccess(`${f.name} marked as ${nextStatus.replace('_', ' ')}.`);
      await loadFaculty();
      await onDataUpdated?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (f) => {
    setError('');
    try {
      await api.deleteFaculty(f.id);
      if (selected?.id === f.id) setSelected(null);
      showSuccess(`Removed ${f.name} from faculty registry.`);
      await loadFaculty();
      await onDataUpdated?.();
    } catch (err) {
      setError(err.message);
    }
  };

  const filtered = useMemo(() => {
    return faculty.filter((f) => {
      if (statusFilter !== 'all' && f.availability_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const subjMatch = (f.eligible_subjects || []).some((s) => s.toLowerCase().includes(q));
        if (!f.name.toLowerCase().includes(q) && !f.department.toLowerCase().includes(q) && !subjMatch) {
          return false;
        }
      }
      return true;
    });
  }, [faculty, statusFilter, search]);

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

      {/* Toolbar */}
      <div className="bg-surface border border-line rounded-md shadow-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, department, subject..."
              className="w-full h-9 pl-8 pr-3 rounded-md border border-line bg-canvas/40 text-[12px] focus:outline-none focus:bg-white focus:border-royal"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-line bg-white text-[12px]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="on_leave">On Leave</option>
            <option value="unavailable">Unavailable</option>
          </select>
        </div>

        <button
          onClick={openAdd}
          className="h-9 px-3.5 rounded-md bg-royal text-white text-[12px] font-medium hover:bg-royal-hover inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" /> Add Faculty
        </button>
      </div>

      {/* Table */}
      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-[12px] text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-royal" /> Loading faculty registry...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-muted">
            No faculty members match the current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="bg-canvas/80 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="px-4 py-2.5">Faculty</th>
                  <th className="px-4 py-2.5">Eligible Subjects</th>
                  <th className="px-4 py-2.5">Declared Free Windows</th>
                  <th className="px-4 py-2.5">Assigned Lectures</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((f) => {
                  const st = STATUS_BADGE[f.availability_status] || STATUS_BADGE.active;
                  return (
                    <tr
                      key={f.id}
                      onClick={() => setSelected(f)}
                      className={`hover:bg-canvas/50 cursor-pointer ${
                        selected?.id === f.id ? 'bg-[#F0F4FF]/50' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-navy">{f.name}</div>
                        <div className="text-[11px] text-muted">{f.department}{f.email ? ` · ${f.email}` : ''}</div>
                      </td>
                      <td className="px-4 py-3">
                        {f.eligible_subjects?.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {f.eligible_subjects.map((s) => (
                              <Badge key={s} variant="navy">{s}</Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted">All subjects (unrestricted)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        {f.free_windows?.length > 0 ? (
                          <span className="text-success">{f.free_windows.map((w) => w.slot_label).join(', ')}</span>
                        ) : (
                          <span className="text-muted font-sans">None listed</span>
                        )}
                        {f.unavailable_windows?.length > 0 && (
                          <div className="text-danger mt-0.5">
                            Unavail: {f.unavailable_windows.map((w) => w.slot_label).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[12px]">
                        {f.assigned_lectures?.length > 0 ? (
                          <div className="space-y-0.5">
                            {f.assigned_lectures.map((l) => (
                              <div key={l.entry_code}>
                                <span className="font-mono text-[11px] text-navy">{l.slot_compact}</span>{' '}
                                {l.class_name} {l.subject}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted">None</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={st.variant}>
                          <StatusDot status={st.dot} />
                          {st.label}
                        </Badge>
                        {f.status_note && (
                          <div className="text-[10px] text-muted mt-0.5 max-w-[160px] truncate">{f.status_note}</div>
                        )}
                      </td>
                      <td
                        className="px-4 py-3 whitespace-nowrap text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          {f.availability_status === 'active' ? (
                            <button
                              onClick={() => handleQuickStatus(f, 'on_leave')}
                              title="Mark On Leave"
                              className="p-1.5 rounded border border-line text-muted hover:text-danger hover:bg-danger-soft"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              onClick={() => handleQuickStatus(f, 'active')}
                              title="Mark Active"
                              className="p-1.5 rounded border border-line text-muted hover:text-success hover:bg-success-soft"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => openEdit(f)}
                            title="Edit faculty"
                            className="p-1.5 rounded border border-line text-muted hover:text-royal hover:bg-canvas"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(f)}
                            title="Delete faculty"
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

      {/* Selected Detail Strip */}
      {selected && (
        <section className="bg-surface border border-line rounded-md shadow-card p-4">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <h3 className="text-[14px] font-semibold text-navy">{selected.name} — Schedule &amp; Profile</h3>
              <p className="text-[11px] text-muted">{selected.department}</p>
            </div>
            <button onClick={() => setSelected(null)} className="p-1 text-muted hover:text-ink">
              <X className="w-4 h-4" />
            </button>
          </div>
          {selected.assigned_lectures?.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {selected.assigned_lectures.map((l) => (
                <div key={l.entry_code} className="rounded border border-line bg-canvas/50 px-3 py-2 text-[12px]">
                  <div className="font-mono text-[11px] font-semibold text-navy">{l.slot_label}</div>
                  <div className="font-medium text-ink">{l.class_name} · {l.subject}</div>
                  <div className="font-mono text-[10px] text-muted">{l.room_name}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[12px] text-muted">No lectures currently assigned to {selected.name}.</div>
          )}
        </section>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4">
          <div className="bg-surface border border-line rounded-md shadow-pop w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-navy">
                {editing ? `Edit Faculty — ${editing.name}` : 'Add Faculty Member'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-muted hover:text-ink">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 text-[12px]">
              <div>
                <label className="block font-medium text-ink mb-1">Full / Short Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Deshpande"
                  className="w-full h-9 px-3 rounded-md border border-line focus:outline-none focus:border-royal"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-ink mb-1">Department *</label>
                  <input
                    type="text"
                    required
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    className="w-full h-9 px-3 rounded-md border border-line focus:outline-none focus:border-royal"
                  />
                </div>
                <div>
                  <label className="block font-medium text-ink mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="name@rscoe.edu.in"
                    className="w-full h-9 px-3 rounded-md border border-line focus:outline-none focus:border-royal"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-ink mb-1">Eligible Subjects (comma-separated)</label>
                <input
                  type="text"
                  value={form.eligible_subjects_text}
                  onChange={(e) => setForm({ ...form, eligible_subjects_text: e.target.value })}
                  placeholder="Leave blank for any subject, or e.g. DSA, DBMS Lab"
                  className="w-full h-9 px-3 rounded-md border border-line focus:outline-none focus:border-royal"
                />
                <p className="text-[10px] text-muted mt-1">
                  If specified, the deterministic engine only recommends this faculty for matching subjects.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-ink mb-1">Status</label>
                  <select
                    value={form.availability_status}
                    onChange={(e) => setForm({ ...form, availability_status: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-md border border-line bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="on_leave">On Leave</option>
                    <option value="unavailable">Unavailable</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-ink mb-1">Status Note</label>
                  <input
                    type="text"
                    value={form.status_note}
                    onChange={(e) => setForm({ ...form, status_note: e.target.value })}
                    placeholder="e.g. Medical leave"
                    className="w-full h-9 px-3 rounded-md border border-line"
                  />
                </div>
              </div>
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
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Faculty'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
