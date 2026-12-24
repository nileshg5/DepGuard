const LABELS = {
  running: 'Running',
  completed: 'Completed',
  partial: 'Incomplete',
  failed: 'Failed',
};

// The status is always written out; colour is an extra cue, not the only one.
export function ScanStatus({ status }) {
  const tone =
    status === 'completed'
      ? 'bg-slate-100 text-slate-800'
      : status === 'partial'
        ? 'bg-amber-100 text-amber-900'
        : status === 'failed'
          ? 'bg-red-100 text-red-900'
          : 'bg-sky-100 text-sky-900';
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-sm font-medium ${tone}`}>
      {LABELS[status] ?? status}
    </span>
  );
}
