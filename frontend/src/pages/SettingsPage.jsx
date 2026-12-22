import { useState } from 'react';
import { CheckCircle2, RotateCcw, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../api';
import { Badge } from '../components/Badge';

export function SettingsPage({ stats, timetable, resources, onDataUpdated }) {
  const [resetting, setResetting] = useState(false);
  const [resetMsg, setResetMsg] = useState('');

  // Independent conflict checker (Test 8 widget)
  const [entryCode, setEntryCode] = useState('TT-003');
  const [facultyName, setFacultyName] = useState('Kulkarni');
  const [roomName, setRoomName] = useState('302');
  const [startTime, setStartTime] = useState('11:00');
  const [endTime, setEndTime] = useState('12:00');
  const [checkResult, setCheckResult] = useState(null);
  const [checking, setChecking] = useState(false);

  const handleReset = async () => {
    setResetting(true);
    setResetMsg('');
    try {
      const res = await api.resetBaseline();
      setResetMsg(res.message);
      await onDataUpdated?.();
    } catch (err) {
      setResetMsg(err.message);
    } finally {
      setResetting(false);
    }
  };

  const handleValidate = async (e) => {
    e.preventDefault();
    setChecking(true);
    setCheckResult(null);
    try {
      const res = await api.validateAssignment({
        entry_code: entryCode,
        faculty_name: facultyName,
        room_name: roomName,
        start_time: startTime,
        end_time: endTime,
      });
      setCheckResult(res);
    } catch (err) {
      setCheckResult({ valid: false, conflicts: [err.message], checks: [] });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* System & AI Status */}
      <section className="bg-surface border border-line rounded-md shadow-card p-5 space-y-4">
        <div>
          <h2 className="text-[14px] font-semibold text-navy">System &amp; AI Configuration</h2>
          <p className="text-[12px] text-muted">
            API keys are strictly stored on the backend server via environment variables and never exposed to the browser.
          </p>
        </div>

        <div className="divide-y divide-line border border-line rounded-md text-[13px]">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-muted">Backend API</span>
            <Badge variant="success">Connected</Badge>
          </div>
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-muted">GEMINI_API_KEY</span>
            <Badge variant={stats?.gemini_configured ? 'success' : 'danger'}>
              {stats?.gemini_configured ? 'Configured (hidden)' : 'Missing in backend/.env'}
            </Badge>
          </div>
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-muted">Gemini Model</span>
            <span className="font-mono text-[12px] text-navy">{stats?.gemini_model || 'gemini-2.5-flash'}</span>
          </div>
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-muted">Department</span>
            <span className="text-ink font-medium">Computer Engineering, JSPM&apos;s RSCOE, Pune</span>
          </div>
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-muted">Active Timetable Version</span>
            <span className="font-mono text-[12px] text-navy">v{stats?.current_version || 1}</span>
          </div>
        </div>
      </section>

      {/* Independent Conflict Validation Tester (Test 8) */}
      <section className="bg-surface border border-line rounded-md shadow-card p-5 space-y-4">
        <div>
          <h2 className="text-[14px] font-semibold text-navy flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-royal" />
            Deterministic Conflict Validator Test
          </h2>
          <p className="text-[12px] text-muted">
            Test assigning any faculty/room/slot to verify the independent scheduling engine rejects clashes (e.g. assign Kulkarni to SY-B DSA at 11–12).
          </p>
        </div>

        <form onSubmit={handleValidate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-[12px]">
          <select
            value={entryCode}
            onChange={(e) => setEntryCode(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-line bg-white"
          >
            {timetable.map((e) => (
              <option key={e.entry_code} value={e.entry_code}>
                {e.class_name} {e.subject}
              </option>
            ))}
          </select>
          <select
            value={facultyName}
            onChange={(e) => setFacultyName(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-line bg-white"
          >
            {(resources?.faculty || []).map((f) => (
              <option key={f.name} value={f.name}>{f.name}</option>
            ))}
          </select>
          <select
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            className="h-9 px-2.5 rounded-md border border-line bg-white"
          >
            {[...(resources?.rooms || []), ...(resources?.labs || [])].map((r) => (
              <option key={r.name} value={r.name}>{r.name}</option>
            ))}
          </select>
          <div className="flex items-center gap-1">
            <input
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-1/2 h-9 px-1.5 rounded-md border border-line font-mono text-[11px]"
            />
            <input
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-1/2 h-9 px-1.5 rounded-md border border-line font-mono text-[11px]"
            />
          </div>
          <button
            type="submit"
            disabled={checking}
            className="h-9 px-3 rounded-md bg-navy text-white font-medium hover:bg-navy/90 disabled:opacity-50"
          >
            {checking ? 'Checking...' : 'Run Check'}
          </button>
        </form>

        {checkResult && (
          <div
            className={`rounded-md border p-3.5 space-y-2 ${
              checkResult.valid
                ? 'border-emerald-200 bg-success-soft/50'
                : 'border-red-200 bg-danger-soft/50'
            }`}
          >
            <div className="flex items-center gap-2 text-[13px] font-semibold">
              {checkResult.valid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-success" />
                  <span className="text-success">Assignment Valid — Zero Conflicts</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-danger" />
                  <span className="text-danger">Assignment Rejected — Conflict Detected</span>
                </>
              )}
            </div>
            <div className="space-y-1 text-[12px]">
              {checkResult.checks.map((c) => (
                <div key={c.check_name} className="flex items-start gap-2">
                  {c.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-danger shrink-0 mt-0.5" />
                  )}
                  <span>
                    <span className="font-medium text-ink">{c.check_name}:</span>{' '}
                    <span className="text-muted">{c.detail}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Reset Demo Baseline */}
      <section className="bg-surface border border-line rounded-md shadow-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[14px] font-semibold text-navy">Reset Sample Database</h2>
          <p className="text-[12px] text-muted">
            Restores the initial AIgnite 2026 sample timetable (v1), clears disruptions, history, and notifications.
          </p>
          {resetMsg && <div className="text-[12px] text-success mt-1.5 font-medium">{resetMsg}</div>}
        </div>
        <button
          onClick={handleReset}
          disabled={resetting}
          className="h-9 px-3.5 rounded-md border border-red-200 bg-danger-soft text-danger text-[12px] font-medium hover:bg-red-100 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {resetting ? 'Resetting...' : 'Reset to Baseline (v1)'}
        </button>
      </section>
    </div>
  );
}
