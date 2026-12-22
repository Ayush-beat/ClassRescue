import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clipboard,
  ClipboardCheck,
  Eye,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { Badge } from '../components/Badge';
import { TimetableTable } from '../components/TimetableGrid';

const EXAMPLE_PROMPTS = [
  'Patil sir is on leave after 11.',
  'Lab 2 PCs are down today.',
  "Patil sir won't be available post 11.",
  'Room 302 is unavailable after 12.',
  'Kulkarni sir cannot take classes today.',
  'Patil sir is unavailable.',
];

export function RescueCenterPage({
  initialPrompt,
  onClearInitialPrompt,
  stats,
  onDataUpdated,
  onNavigate,
}) {
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [retryingNotice, setRetryingNotice] = useState(false);
  const [lastAttemptMessage, setLastAttemptMessage] = useState('');
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [selectedAltId, setSelectedAltId] = useState(null);
  const [showSimulation, setShowSimulation] = useState(false);
  const [applying, setApplying] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState(null);
  const [copiedKey, setCopiedKey] = useState(null);
  const [listening, setListening] = useState(false);
  const [recordingUnresolved, setRecordingUnresolved] = useState(false);
  const [unresolvedRecorded, setUnresolvedRecorded] = useState(false);
  const recognitionRef = useRef(null);

  const runAnalysis = async (promptText) => {
    const trimmed = (promptText ?? message).trim();
    if (!trimmed) return;
    setLastAttemptMessage(trimmed);
    setLoading(true);
    setRetryingNotice(false);
    setError(null);
    setResult(null);
    setAppliedInfo(null);
    setShowSimulation(false);
    setSelectedAltId(null);
    setUnresolvedRecorded(false);

    // If the request takes longer than ~2.5s, surface an honest high-demand retry status
    const slowTimer = setTimeout(() => {
      setRetryingNotice(true);
    }, 2500);

    try {
      const data = await api.analyseDisruption(trimmed);
      setResult(data);
      if (data.alternatives && data.alternatives.length > 0) {
        setSelectedAltId(data.alternatives[0].alternative_id);
      }
    } catch (err) {
      setError({
        status: err.status,
        message: err.message || 'AI service is temporarily unavailable. Please try again shortly.',
      });
    } finally {
      clearTimeout(slowTimer);
      setRetryingNotice(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt) {
      setMessage(initialPrompt);
      onClearInitialPrompt?.();
      runAnalysis(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  const handleVoiceToggle = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError({
        status: 0,
        message: 'Voice input is not supported in this browser. Please type your disruption message.',
      });
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setMessage((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognitionRef.current = recognition;
    recognition.start();
  };

  const selectedAlt = result?.alternatives?.find((a) => a.alternative_id === selectedAltId) || null;

  const handleApply = async () => {
    if (!result?.resolved_disruption || !selectedAlt) return;
    setApplying(true);
    setError(null);
    try {
      const res = await api.applyDisruption(result.resolved_disruption, selectedAlt, true);
      setAppliedInfo(res);
      setShowSimulation(false);
      await onDataUpdated?.();
    } catch (err) {
      setError({ status: err.status, message: err.message });
    } finally {
      setApplying(false);
    }
  };

  const handleRecordUnresolved = async () => {
    if (!result?.resolved_disruption) return;
    setRecordingUnresolved(true);
    try {
      await api.recordUnresolved(result.resolved_disruption);
      setUnresolvedRecorded(true);
      await onDataUpdated?.();
    } catch (err) {
      setError({ status: err.status, message: err.message });
    } finally {
      setRecordingUnresolved(false);
    }
  };

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const handleCancelSimulation = () => {
    setShowSimulation(false);
  };

  const handleResetWorkspace = () => {
    setMessage('');
    setResult(null);
    setError(null);
    setAppliedInfo(null);
    setShowSimulation(false);
    setSelectedAltId(null);
    setUnresolvedRecorded(false);
  };

  return (
    <div className="space-y-5">
      {/* Incident Composer */}
      <section className="bg-surface border border-line rounded-md shadow-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-2 bg-canvas/40">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-royal" />
            <h2 className="text-[14px] font-semibold text-navy">Incident Intake Workspace</h2>
            <Badge variant="navy" mono>
              Base: Timetable v{stats?.current_version ?? 1}
            </Badge>
            {stats?.active_disruptions > 0 && (
              <Badge variant="warning" mono>
                {stats.active_disruptions} active constraint(s)
              </Badge>
            )}
          </div>
          {(result || error || appliedInfo) && (
            <button
              onClick={handleResetWorkspace}
              className="text-[12px] font-medium text-muted hover:text-navy inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> New Incident
            </button>
          )}
        </div>

        <div className="p-5 space-y-3">
          <div>
            <label htmlFor="disruption-input" className="block text-[12px] font-medium text-ink mb-1.5">
              Describe the timetable disruption in plain language (English, Hindi, or Marathi)
            </label>
            <div className="relative">
              <textarea
                id="disruption-input"
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    runAnalysis(message);
                  }
                }}
                placeholder="Describe what went wrong with today's timetable..."
                className="w-full px-3.5 py-2.5 pr-11 rounded-md border border-line bg-canvas/30 text-[13px] text-ink placeholder:text-muted focus:outline-none focus:bg-white focus:border-royal focus:ring-2 focus:ring-royal/15 resize-none"
              />
              <button
                type="button"
                onClick={handleVoiceToggle}
                title={listening ? 'Stop voice capture' : 'Dictate disruption'}
                className={`absolute right-2.5 bottom-2.5 p-1.5 rounded-md border transition-colors ${
                  listening
                    ? 'bg-danger text-white border-danger'
                    : 'bg-white text-muted border-line hover:text-navy'
                }`}
                aria-label="Toggle voice input"
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted mr-1">Examples:</span>
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setMessage(ex)}
                  className="text-[11px] px-2 py-1 rounded border border-line bg-canvas text-ink/80 hover:border-royal/50 hover:text-royal transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => runAnalysis(message)}
              disabled={loading || !message.trim()}
              className="h-9 px-4 rounded-md bg-royal text-white text-[13px] font-medium hover:bg-royal-hover transition-colors disabled:opacity-50 inline-flex items-center gap-2 shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {retryingNotice
                    ? 'Gemini is experiencing high demand. Retrying...'
                    : 'Analysing & Validating...'}
                </>
              ) : (
                <>
                  Process Disruption
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
          <div className="text-[11px] text-muted">
            Pipeline: Gemini NLU Extraction → Pydantic Validation → Deterministic Interval-Overlap Solver → Independent Clash Verification.
          </div>
        </div>
      </section>

      {/* Configuration / API Error */}
      {error && (
        <div className="rounded-md border border-red-200 bg-danger-soft p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <XCircle className="w-5 h-5 text-danger shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-danger">
                {error.message?.toLowerCase().includes('gemini_api_key is not configured')
                  ? 'Gemini Configuration Required'
                  : error.message?.toLowerCase().includes('invalid gemini api key')
                    ? 'Gemini API Key Configuration Error'
                    : error.message?.toLowerCase().includes('model')
                      ? 'Gemini Model Configuration Error'
                      : error.message?.toLowerCase().includes('temporarily unavailable')
                        ? 'AI Service Temporarily Unavailable'
                        : 'Disruption Analysis Error'}
              </div>
              <p className="text-[12px] text-ink/90 mt-1 leading-relaxed">{error.message}</p>
              {error.message?.toLowerCase().includes('gemini_api_key is not configured') && (
                <p className="text-[11px] font-mono text-muted mt-2">
                  Add GEMINI_API_KEY=&lt;your_key&gt; in backend/.env and restart uvicorn.
                </p>
              )}
              <p className="text-[11px] text-muted mt-1.5">
                No timetable changes were applied and no duplicate disruption was recorded.
              </p>
            </div>
          </div>
          {(lastAttemptMessage || message.trim()) && (
            <button
              type="button"
              onClick={() => runAnalysis(lastAttemptMessage || message)}
              disabled={loading}
              className="shrink-0 h-8 px-3 rounded-md bg-white border border-red-200 text-[12px] font-medium text-danger hover:bg-red-50 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 self-start"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry Analysis
            </button>
          )}
        </div>
      )}

      {/* Clarification Required State */}
      {result?.status === 'needs_clarification' && (
        <section className="rounded-md border border-amber-200 bg-warning-soft/70 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <HelpCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-[14px] font-semibold text-navy">Clarification Needed Before Rescheduling</h3>
              <p className="text-[13px] text-ink mt-1">{result.clarification_question}</p>
              <p className="text-[11px] text-muted mt-1">
                ClassRescue never guesses missing periods or resources. Refine your message below and re-run.
              </p>
            </div>
          </div>
          {result.extracted?.resource_name && (
            <div className="flex flex-wrap gap-2 pl-8">
              <button
                onClick={() => {
                  const refined = `${result.extracted.resource_name} is unavailable for the whole day today.`;
                  setMessage(refined);
                  runAnalysis(refined);
                }}
                className="px-3 py-1.5 rounded-md bg-white border border-amber-300 text-[12px] font-medium text-ink hover:bg-amber-50"
              >
                Whole day today
              </button>
              {['10–11', '11–12', '12–1', 'after 11', 'after 12'].map((slot) => (
                <button
                  key={slot}
                  onClick={() => {
                    const refined = `${result.extracted.resource_name} is unavailable ${slot}.`;
                    setMessage(refined);
                    runAnalysis(refined);
                  }}
                  className="px-3 py-1.5 rounded-md bg-white border border-amber-300 text-[12px] font-medium text-ink hover:bg-amber-50 font-mono"
                >
                  {slot}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* No Affected Classes State */}
      {result?.status === 'no_affected_classes' && (
        <section className="rounded-md border border-emerald-200 bg-success-soft/60 p-5 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
          <div>
            <h3 className="text-[14px] font-semibold text-navy">No Lectures Affected</h3>
            <p className="text-[13px] text-ink mt-1">{result.message}</p>
          </div>
        </section>
      )}

      {/* Applied Success Confirmation + Student Notices */}
      {appliedInfo && (
        <section className="bg-surface border border-emerald-200 rounded-md shadow-card overflow-hidden">
          <div className="bg-success-soft px-5 py-3.5 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-success" />
              <div>
                <div className="text-[14px] font-semibold text-navy">
                  Timetable Updated — {appliedInfo.disruption_code} (v{appliedInfo.version_number})
                </div>
                <div className="text-[12px] text-success">{appliedInfo.message}</div>
              </div>
            </div>
            <button
              onClick={() => onNavigate('timetable')}
              className="px-3 py-1.5 rounded-md bg-white border border-emerald-300 text-[12px] font-medium text-navy hover:bg-emerald-50 inline-flex items-center gap-1.5"
            >
              View Live Timetable <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-muted mb-2">
                Generated Student Announcements
              </h3>
              <div className="space-y-2.5">
                {appliedInfo.notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-md border border-line bg-canvas/50 p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="navy" mono>{n.class_name}</Badge>
                        <Badge variant="neutral">{n.subject}</Badge>
                        <Badge variant="neutral" mono>{n.time_slot}</Badge>
                        <Badge variant={n.source === 'gemini' ? 'blue' : 'neutral'}>
                          {n.source === 'gemini' ? 'Gemini drafted' : 'Structured notice'}
                        </Badge>
                      </div>
                      <p className="text-[13px] text-ink leading-relaxed">{n.message}</p>
                    </div>
                    <button
                      onClick={() => handleCopy(n.message, `applied-${n.id}`)}
                      className="shrink-0 px-2.5 py-1.5 rounded-md border border-line bg-white text-[12px] font-medium text-ink hover:bg-canvas inline-flex items-center gap-1.5"
                    >
                      {copiedKey === `applied-${n.id}` ? (
                        <>
                          <ClipboardCheck className="w-3.5 h-3.5 text-success" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Clipboard className="w-3.5 h-3.5 text-muted" />
                          Copy Notice
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted mt-2">
                Notice is ready to copy into your class group. No external message has been sent automatically.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Structured Disruption Extraction & Affected Classes */}
      {result && result.resolved_disruption && !appliedInfo && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <section className="bg-surface border border-line rounded-md shadow-card p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2.5">
              1. Detected Disruption (Gemini NLU)
            </div>
            <dl className="space-y-2 text-[12px]">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Resource</dt>
                <dd className="font-mono font-semibold text-navy">
                  {result.resolved_disruption.resource_name} ({result.resolved_disruption.resource_type})
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Window</dt>
                <dd className="font-mono text-ink">
                  {result.resolved_disruption.start_time}–{result.resolved_disruption.end_time}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Scope</dt>
                <dd className="capitalize text-ink">{result.resolved_disruption.scope}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Type</dt>
                <dd className="capitalize text-ink">{result.resolved_disruption.disruption_type}</dd>
              </div>
            </dl>
            <div className="mt-3 pt-2.5 border-t border-line text-[11px] text-muted">
              {result.resolved_disruption.interpreted_summary}
            </div>
          </section>

          <section className="lg:col-span-2 bg-surface border border-line rounded-md shadow-card p-4">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                2. Impact Analysis &amp; Affected Lectures ({result.affected_entries.length})
              </div>
              {result.impact && (
                <Badge variant="warning" mono>
                  {result.impact.affected_classes_count} class(es) affected
                </Badge>
              )}
            </div>
            <div className="space-y-2">
              {result.affected_entries.map((entry) => (
                <div
                  key={entry.entry_code}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-200 border-l-[3px] border-l-warning bg-warning-soft/50 px-3 py-2 text-[12px]"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-navy">{entry.slot_label}</span>
                    <span className="font-semibold text-ink">{entry.class_name}</span>
                    <span className="text-ink">{entry.subject}</span>
                    {entry.is_lab && <Badge variant="blue">Lab</Badge>}
                  </div>
                  <div className="font-mono text-[11px] text-muted">
                    {entry.faculty_name} · {entry.room_name.toLowerCase().startsWith('lab') ? entry.room_name : `Room ${entry.room_name}`}
                  </div>
                </div>
              ))}
            </div>
            {result.impact?.previously_modified_repaired > 0 && (
              <div className="mt-2.5 text-[11px] text-amber-800 bg-warning-soft border border-amber-200 rounded px-2.5 py-1.5">
                Note: This disruption impacts {result.impact.previously_modified_repaired} previously modified lecture(s). The engine is repairing them while preserving all other earlier changes.
              </div>
            )}
          </section>
        </div>
      )}

      {/* No Valid Solution State */}
      {result?.status === 'no_solution' && (
        <section className="bg-surface border border-red-200 rounded-md shadow-card overflow-hidden">
          <div className="bg-danger-soft px-5 py-3.5 border-b border-red-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-danger" />
              <div>
                <h3 className="text-[14px] font-semibold text-navy">No Feasible Conflict-Free Solution Found</h3>
                <p className="text-[12px] text-danger">{result.message}</p>
              </div>
            </div>
            <button
              onClick={handleRecordUnresolved}
              disabled={recordingUnresolved || unresolvedRecorded}
              className="px-3 py-1.5 rounded-md bg-white border border-red-200 text-[12px] font-medium text-danger hover:bg-red-50 disabled:opacity-60"
            >
              {unresolvedRecorded ? 'Logged in History' : recordingUnresolved ? 'Logging...' : 'Log Unresolved Incident'}
            </button>
          </div>
          <div className="p-5 space-y-4">
            {result.no_solution_details.map((ns) => (
              <div key={ns.entry_code} className="space-y-3">
                <div className="text-[13px] font-medium text-ink">
                  Cannot reschedule <span className="font-semibold text-danger">{ns.class_name} {ns.subject}</span> ({ns.time_slot}): {ns.reason}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded border border-line bg-canvas/50 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">
                      Blocking Constraints
                    </div>
                    <ul className="space-y-1.5 text-[12px] text-ink/90">
                      {ns.blocking_constraints.map((c, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <XCircle className="w-3.5 h-3.5 text-danger shrink-0 mt-0.5" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded border border-line bg-canvas/50 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">
                      Recommended Next Steps
                    </div>
                    <ul className="space-y-1.5 text-[12px] text-ink/90">
                      {ns.next_steps.map((s, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <AlertCircle className="w-3.5 h-3.5 text-royal shrink-0 mt-0.5" />
                          <span>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Resolution Alternatives Comparison & Validation */}
      {result?.status === 'resolved' && !appliedInfo && selectedAlt && (
        <>
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-navy uppercase tracking-wider">
                3. Validated Replacement Alternatives ({result.alternatives.length})
              </h3>
              <span className="text-[11px] text-muted">
                Ranked by minimal disruption · Only genuinely valid conflict-free options shown
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {result.alternatives.map((alt) => {
                const isSelected = alt.alternative_id === selectedAltId;
                return (
                  <button
                    key={alt.alternative_id}
                    type="button"
                    onClick={() => {
                      setSelectedAltId(alt.alternative_id);
                      setShowSimulation(false);
                    }}
                    className={`text-left rounded-md border p-4 transition-all flex flex-col justify-between ${
                      isSelected
                        ? 'bg-white border-royal ring-2 ring-royal/15 shadow-pop'
                        : 'bg-surface border-line hover:border-slate-300 shadow-card'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-muted">
                            {alt.alternative_id}
                          </span>
                          {alt.is_recommended && <Badge variant="success">Recommended</Badge>}
                        </div>
                        <span className="font-mono text-[10px] text-muted">
                          Score {alt.score}
                        </span>
                      </div>
                      <div className="text-[14px] font-semibold text-navy mb-2">{alt.label}</div>

                      <div className="space-y-1.5 mb-3">
                        {alt.changes.map((ch) => (
                          <div key={ch.entry_code} className="text-[11px] rounded bg-canvas px-2.5 py-1.5 border border-line/80 space-y-0.5">
                            <div className="font-semibold text-ink">{ch.class_name} · {ch.subject}</div>
                            <div className="font-mono text-[10px] text-muted">
                              {ch.before_slot_label} → <span className="text-success font-medium">{ch.after_slot_label}</span>
                            </div>
                            <div className="font-mono text-[10px] text-muted">
                              {ch.before_faculty} → <span className="text-success font-medium">{ch.after_faculty}</span> · {ch.before_room} → <span className="text-success font-medium">{ch.after_room}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-line flex items-center justify-between text-[11px]">
                      <span className="text-muted">
                        {alt.total_entries_changed} entry · {alt.total_field_changes} change(s)
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-success">
                        <ShieldCheck className="w-3.5 h-3.5" /> Validated
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Decision Rationale + Evidence + Validation Checks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-surface border border-line rounded-md shadow-card p-4 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                4. Explainable Decision &amp; Availability Evidence
              </div>
              <p className="text-[13px] text-ink leading-relaxed">{selectedAlt.explanation}</p>

              <div className="space-y-1.5">
                {selectedAlt.changes.flatMap((ch) =>
                  ch.evidence.map((ev, i) => (
                    <div key={`${ch.entry_code}-${i}`} className="flex items-start gap-2 text-[12px] text-ink/90 bg-canvas rounded px-3 py-1.5 border border-line">
                      <Check className="w-3.5 h-3.5 text-success shrink-0 mt-0.5" />
                      <span>{ev}</span>
                    </div>
                  ))
                )}
              </div>

              {selectedAlt.rejected_alternatives && selectedAlt.rejected_alternatives.length > 0 && (
                <div className="pt-2 border-t border-line">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">
                    Rejected Alternatives (Why others were ruled out)
                  </div>
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                    {selectedAlt.rejected_alternatives.slice(0, 6).map((rej, idx) => (
                      <div key={idx} className="text-[11px] flex items-start gap-2 text-muted">
                        <XCircle className="w-3.5 h-3.5 text-danger/70 shrink-0 mt-0.5" />
                        <span>
                          <span className="font-mono font-medium text-ink">{rej.resource_or_slot}</span>: {rej.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="bg-surface border border-line rounded-md shadow-card p-4 space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    5. Independent Conflict Validation Matrix
                  </div>
                  <Badge variant={selectedAlt.validation_passed ? 'success' : 'danger'}>
                    {selectedAlt.validation_passed ? 'All Checks Passed' : 'Failed'}
                  </Badge>
                </div>
                <div className="divide-y divide-line border border-line rounded-md overflow-hidden">
                  {selectedAlt.validation_checks.map((chk) => (
                    <div key={chk.check_name} className="px-3 py-2.5 flex items-start gap-2.5 text-[12px] bg-white">
                      {chk.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-medium text-ink">{chk.check_name}</div>
                        <div className="text-[11px] text-muted">{chk.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-line flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSimulation((s) => !s)}
                  className="h-9 px-3.5 rounded-md border border-line bg-surface text-[13px] font-medium text-ink hover:bg-canvas inline-flex items-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5 text-muted" />
                  {showSimulation ? 'Hide Preview' : 'What-If Preview'}
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={applying || !selectedAlt.validation_passed}
                  className="h-9 px-4 rounded-md bg-success text-white text-[13px] font-medium hover:bg-emerald-700 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  {applying ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Applying...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Apply Rescheduling
                    </>
                  )}
                </button>
              </div>
            </section>
          </div>

          {/* What-If Simulation Preview */}
          {showSimulation && (
            <section className="bg-surface border border-royal/40 rounded-md shadow-pop overflow-hidden">
              <div className="px-4 py-3 bg-[#F0F4FF] border-b border-blue-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[13px] font-semibold text-navy">
                    What-If Simulation Preview ({selectedAlt.alternative_id})
                  </h3>
                  <p className="text-[11px] text-muted">
                    No changes have been saved yet. Review the proposed timetable below before committing.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleCancelSimulation}
                    className="px-3 py-1.5 rounded-md bg-white border border-line text-[12px] font-medium text-ink hover:bg-canvas"
                  >
                    Cancel Simulation
                  </button>
                  <button
                    onClick={handleApply}
                    disabled={applying}
                    className="px-3 py-1.5 rounded-md bg-success text-white text-[12px] font-medium hover:bg-emerald-700"
                  >
                    {applying ? 'Applying...' : 'Confirm & Apply'}
                  </button>
                </div>
              </div>
              <TimetableTable
                entries={selectedAlt.proposed_timetable.map((e) => ({
                  ...e,
                  slot_label: `${e.start_time}–${e.end_time}`,
                  original_slot_label: `${e.original_start_time}–${e.original_end_time}`,
                }))}
                compact
                showOriginal
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
