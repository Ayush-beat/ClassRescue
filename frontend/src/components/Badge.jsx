const VARIANT_CLASSES = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  navy: 'bg-[#EEF2F6] text-navy border-slate-200',
  blue: 'bg-blue-50 text-royal border-blue-200',
  success: 'bg-success-soft text-success border-emerald-200',
  warning: 'bg-warning-soft text-amber-800 border-amber-200',
  danger: 'bg-danger-soft text-danger border-red-200',
};

export function Badge({ children, variant = 'neutral', mono = false, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium border whitespace-nowrap ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral
      } ${mono ? 'font-mono' : ''} ${className}`}
    >
      {children}
    </span>
  );
}

export function StatusDot({ status }) {
  const map = {
    original: 'bg-slate-300',
    affected: 'bg-warning',
    rescheduled: 'bg-success',
    unresolved: 'bg-danger',
    available: 'bg-success',
    busy: 'bg-warning',
    unavailable: 'bg-danger',
    applied: 'bg-success',
    reverted: 'bg-slate-400',
  };
  return <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${map[status] || 'bg-slate-300'}`} />;
}
