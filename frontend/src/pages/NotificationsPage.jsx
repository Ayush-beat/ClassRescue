import { useState } from 'react';
import { Bell, Clipboard, ClipboardCheck, Loader2, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { Badge } from '../components/Badge';

export function NotificationsPage({ notifications, timetable, onDataUpdated }) {
  const [copiedId, setCopiedId] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const hasModified = timetable.some((e) => e.status === 'rescheduled');

  const handleCopy = async (text, id) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleRegenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      await api.generateNotifications({ regenerate: true });
      await onDataUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-surface border border-line rounded-md shadow-card px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold text-navy flex items-center gap-1.5">
            <Bell className="w-4 h-4 text-royal" />
            Student Class-Group Announcements
          </h2>
          <p className="text-[12px] text-muted">
            Copy-ready notices generated for every rescheduled class. Notices are never sent externally without coordinator action.
          </p>
        </div>

        <button
          onClick={handleRegenerate}
          disabled={generating || !hasModified}
          className="h-9 px-3.5 rounded-md border border-line bg-white text-[12px] font-medium text-ink hover:bg-canvas disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {generating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-muted" />
          )}
          Regenerate for Modified Classes
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-danger-soft px-4 py-2.5 text-[12px] text-danger">
          {error}
        </div>
      )}

      {notifications.length === 0 ? (
        <div className="bg-surface border border-line rounded-md shadow-card px-6 py-12 text-center">
          <Bell className="w-6 h-6 text-slate-300 mx-auto mb-2" />
          <div className="text-[13px] font-medium text-ink">No student announcements yet</div>
          <p className="text-[12px] text-muted mt-1">
            Apply a disruption resolution in the AI Rescue Center to automatically generate concise notices per affected class.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {notifications.map((n) => (
            <div key={n.id} className="bg-surface border border-line rounded-md shadow-card p-4 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="navy" mono>{n.class_name}</Badge>
                    <Badge variant="neutral">{n.subject}</Badge>
                    <Badge variant="neutral" mono>{n.time_slot}</Badge>
                  </div>
                  <Badge variant={n.source === 'gemini' ? 'blue' : 'neutral'}>
                    {n.source === 'gemini' ? 'Gemini' : 'Structured'}
                  </Badge>
                </div>

                <div className="rounded border border-line bg-canvas/60 p-3 text-[13px] text-ink leading-relaxed">
                  {n.message}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted">
                <span className="font-mono">
                  {n.disruption_code ? `${n.disruption_code} · ` : ''}
                  {new Date(n.created_at).toLocaleString('en-IN')}
                </span>
                <button
                  onClick={() => handleCopy(n.message, n.id)}
                  className="px-2.5 py-1 rounded border border-line bg-white text-[12px] font-medium text-ink hover:bg-canvas inline-flex items-center gap-1.5"
                >
                  {copiedId === n.id ? (
                    <>
                      <ClipboardCheck className="w-3.5 h-3.5 text-success" /> Copied
                    </>
                  ) : (
                    <>
                      <Clipboard className="w-3.5 h-3.5 text-muted" /> Copy Notice
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
