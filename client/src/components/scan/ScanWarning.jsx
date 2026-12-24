import { checkLabel, reasonText } from '../../lib/reasons.js';

const LIST_LIMIT = 50;

// A partial or failed scan must never read as clean. This is the warning for those cases.
// A completed scan renders nothing here, and nothing in this file says "all clear".
export function ScanWarning({ scan }) {
  if (!scan) return null;

  if (scan.status === 'running') {
    return (
      <p role="status" className="rounded bg-sky-50 p-3 text-sm text-sky-900">
        This scan is still running.
      </p>
    );
  }

  if (scan.status === 'failed') {
    return (
      <div role="alert" className="rounded border border-red-300 bg-red-50 p-4 text-red-900">
        <p className="font-semibold">This scan could not check the packages.</p>
        <p className="mt-1 text-sm">
          No result from this scan says a package is safe. Run the scan again later.
        </p>
        {scan.error && <p className="mt-2 text-sm">Server message: {scan.error}</p>}
      </div>
    );
  }

  if (scan.status !== 'partial') return null;

  const groups = (scan.coverage ?? []).filter((item) => item.notChecked.length > 0);
  return (
    <div role="alert" className="rounded border border-amber-400 bg-amber-50 p-4 text-amber-950">
      <p className="font-semibold">This scan is incomplete.</p>
      <p className="mt-1 text-sm">
        Some packages were not checked, so the findings and the risk score may be missing problems.
        Packages below are listed as not checked.
      </p>
      {groups.map((group) => {
        const shown = group.notChecked.slice(0, LIST_LIMIT);
        const hidden = group.notChecked.length - shown.length;
        return (
          <section key={group.check} className="mt-3">
            <h3 className="text-sm font-semibold">
              {checkLabel(group.check)}: {group.notChecked.length} not checked
            </h3>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {shown.map((gap) => (
                <li key={`${gap.name}@${gap.version}-${gap.reason}`}>
                  <span className="font-mono">
                    {gap.name}@{gap.version}
                  </span>{' '}
                  - {reasonText(gap.reason)}
                </li>
              ))}
            </ul>
            {hidden > 0 && <p className="mt-1 text-sm">and {hidden} more</p>}
          </section>
        );
      })}
    </div>
  );
}
