import { MaliciousBadge, SeverityBadge } from './SeverityBadge.jsx';
import { PillSwitch } from '../ui/PillSwitch.jsx';
import { Pagination } from '../ui/Pagination.jsx';
import { EmptyState } from '../ui/StateViews.jsx';

export const SEVERITY_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
  { value: 'unknown', label: 'Unknown' },
];
export const TYPE_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'vulnerability', label: 'Vulnerabilities' },
  { value: 'signal', label: 'npm signals' },
];
export const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'fixed', label: 'Fixed' },
  { value: 'ignored', label: 'Ignored' },
];

const STATUS_TEXT = { open: 'Open', fixed: 'Fixed', ignored: 'Ignored' };

export function FindingsTable({
  items,
  total,
  page,
  limit,
  filters,
  onFilterChange,
  onPageChange,
  onSelect,
  selectedId,
  checkedIds,
  onToggle,
  onToggleAll,
}) {
  const pageIds = items.map((finding) => finding.id);
  const allChecked = pageIds.length > 0 && pageIds.every((id) => checkedIds.includes(id));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <PillSwitch
          id="filter-severity"
          label="Filter by severity"
          variant="filter"
          options={SEVERITY_OPTIONS}
          value={filters.severity}
          onChange={(value) => onFilterChange({ ...filters, severity: value })}
        />
        <PillSwitch
          id="filter-type"
          label="Filter by type"
          variant="filter"
          options={TYPE_OPTIONS}
          value={filters.type}
          onChange={(value) => onFilterChange({ ...filters, type: value })}
        />
        <PillSwitch
          id="filter-status"
          label="Filter by status"
          variant="filter"
          options={STATUS_OPTIONS}
          value={filters.status}
          onChange={(value) => onFilterChange({ ...filters, status: value })}
        />
      </div>

      {items.length === 0 ? (
        <EmptyState title="No findings match these filters">
          Change the filters to see more. A scan with no findings is not the same as a safe package
          list; check the coverage above.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Findings, highest score first</caption>
            <thead className="border-b border-slate-200 text-slate-600">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={(event) => onToggleAll(pageIds, event.target.checked)}
                    aria-label="Select all findings on this page"
                  />
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Severity
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Package
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Issue
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Status
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Score
                </th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((finding) => (
                <tr
                  key={finding.id}
                  className={`border-b border-slate-100 align-top ${
                    finding.id === selectedId ? 'bg-slate-50' : ''
                  }`}
                >
                  <td className="py-2 pr-3">
                    <input
                      type="checkbox"
                      checked={checkedIds.includes(finding.id)}
                      onChange={() => onToggle(finding.id)}
                      aria-label={`Select ${finding.packageName} ${finding.osvId ?? finding.signalKind}`}
                    />
                  </td>
                  <td className="py-2 pr-3">
                    {finding.malicious ? (
                      <MaliciousBadge />
                    ) : finding.kind === 'vulnerability' ? (
                      <SeverityBadge severity={finding.severity} />
                    ) : (
                      <span className="text-slate-600">npm signal</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <span className="font-mono">{finding.packageName}</span>
                    <span className="block text-xs text-slate-600">
                      {finding.direct ? 'Direct' : 'Indirect'}
                      {finding.dev ? ', dev' : ''}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    {finding.kind === 'vulnerability' ? (
                      <span className="font-mono">{finding.osvId}</span>
                    ) : (
                      <span>{finding.signalKind}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    {STATUS_TEXT[finding.status] ?? finding.status}
                    {finding.reopened && <span className="block text-xs">Reopened</span>}
                    {finding.escalated && (
                      <span className="block text-xs">Changed since it was ignored</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">{finding.score}</td>
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => onSelect(finding)}
                      aria-pressed={finding.id === selectedId}
                      aria-label={`Details for ${finding.packageName}`}
                      className="rounded border border-slate-300 bg-white px-2 py-1"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} limit={limit} total={total} onPageChange={onPageChange} />
    </div>
  );
}
