const SEVERITY = {
  critical: { label: 'Critical', icon: '▲▲' },
  high: { label: 'High', icon: '▲' },
  medium: { label: 'Medium', icon: '■' },
  low: { label: 'Low', icon: '●' },
  unknown: { label: 'Unknown', icon: '?' },
};

// Text and an icon say the severity; the colour only adds emphasis.
export function SeverityBadge({ severity }) {
  const entry = SEVERITY[severity] ?? { label: 'Not rated', icon: '–' };
  return (
    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-sm text-slate-900">
      <span aria-hidden="true">{entry.icon}</span>
      {entry.label}
    </span>
  );
}

export function MaliciousBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded bg-red-700 px-2 py-0.5 text-sm font-semibold text-white">
      <span aria-hidden="true">⚠</span>
      Malicious package
    </span>
  );
}
