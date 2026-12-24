import { Link } from 'react-router';
import { ApproximateNote } from '../scan/ApproximateNote.jsx';
import { EmptyState } from '../ui/StateViews.jsx';
import { ScanStatus } from '../scan/ScanStatus.jsx';

// Risk over time as a line, drawn with SVG. The table beside it carries the same numbers, so the
// trend is never the only way to read them.
function RiskTrend({ points }) {
  const scored = points.filter((p) => typeof p.riskScore === 'number');
  if (scored.length < 2) return null;
  const width = 600;
  const height = 120;
  const pad = 8;
  const step = (width - pad * 2) / (scored.length - 1);
  const coords = scored.map((p, index) => ({
    x: pad + index * step,
    y: pad + (1 - Math.min(100, Math.max(0, p.riskScore)) / 100) * (height - pad * 2),
  }));
  const line = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-32 w-full"
      role="img"
      aria-label={`Risk score trend over ${scored.length} scans. Table below lists each value.`}
    >
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" />
      {coords.map((c, index) => (
        <circle key={index} cx={c.x} cy={c.y} r="4" fill="currentColor" />
      ))}
    </svg>
  );
}

export function ScanHistory({ items, projectId }) {
  if (items.length === 0) {
    return (
      <EmptyState title="No scans yet">Run a scan on an upload to see the history here.</EmptyState>
    );
  }
  // History is oldest first; show the newest at the top of the table.
  const rows = [...items].reverse();
  return (
    <div className="space-y-4">
      <RiskTrend points={items} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Scan history, newest first</caption>
          <thead className="border-b border-slate-200 text-slate-600">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">
                Started
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Status
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Risk
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Change
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Vulnerable packages
              </th>
              <th scope="col" className="py-2 font-medium">
                Scan
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.scanId} className="border-b border-slate-100 align-top">
                <td className="py-2 pr-4">{new Date(row.startedAt).toLocaleString()}</td>
                <td className="py-2 pr-4">
                  <ScanStatus status={row.status} />
                  {row.approximate && (
                    <span className="ml-2 text-xs text-sky-900">Approximate</span>
                  )}
                </td>
                <td className="py-2 pr-4">{row.riskScore ?? '–'}</td>
                <td className="py-2 pr-4">
                  {row.riskDelta === null || row.riskDelta === undefined
                    ? '–'
                    : row.riskDelta > 0
                      ? `Up ${row.riskDelta}`
                      : row.riskDelta < 0
                        ? `Down ${Math.abs(row.riskDelta)}`
                        : 'No change'}
                </td>
                <td className="py-2 pr-4">{row.vulnerablePackages}</td>
                <td className="py-2">
                  <Link
                    to={`/projects/${projectId}/scans/${row.scanId}`}
                    className="underline underline-offset-2"
                  >
                    Open scan
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ApproximateNote approximate={items.some((row) => row.approximate)} />
    </div>
  );
}
