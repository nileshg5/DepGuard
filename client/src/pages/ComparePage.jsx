import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { compareScans, listScans } from '../api/endpoints.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ScanStatus } from '../components/scan/ScanStatus.jsx';
import { SeverityBadge } from '../components/scan/SeverityBadge.jsx';
import { Skeleton, SkeletonHandoff } from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateViews.jsx';
import { useAsyncData } from '../hooks/useAsyncData.js';
import { messageFor } from '../lib/errors.js';

// Plain words for each category. "Not checked" comes first on the page, because those findings
// cannot be placed as new or resolved.
const GAP_REASON = {
  'base-not-checked':
    'The earlier scan did not check this package, so it cannot say whether this is new.',
  'head-not-checked':
    'The later scan did not check this package, so it cannot say whether this was fixed.',
};

function scanLabel(scan) {
  return `${new Date(scan.createdAt).toLocaleString()} (${scan.status}, risk ${scan.riskScore ?? '–'})`;
}

function CategoryList({ title, description, category, renderItem }) {
  if (!category || category.count === 0) {
    return (
      <section className="space-y-1">
        <h3 className="font-medium">
          {title} <span className="text-slate-600">(0)</span>
        </h3>
        <p className="text-sm text-slate-600">None.</p>
      </section>
    );
  }
  return (
    <section className="space-y-2">
      <h3 className="font-medium">
        {title} <span className="text-slate-600">({category.count})</span>
      </h3>
      <p className="text-sm text-slate-700">{description}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {category.items.map((item) => (
          <li key={`${item.fingerprint}-${item.reason ?? ''}`}>{renderItem(item)}</li>
        ))}
      </ul>
      {category.truncated && (
        <p role="note" className="text-sm text-slate-700">
          Only the first {category.items.length} are listed. There are {category.count} in total.
        </p>
      )}
    </section>
  );
}

function ComparisonResult({ result }) {
  const { base, head, categories } = result;
  const baseWeak = base.status !== 'completed';
  const headWeak = head.status !== 'completed';
  return (
    <div className="space-y-6">
      {(baseWeak || headWeak) && (
        <p
          role="alert"
          className="rounded border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950"
        >
          {baseWeak && `The earlier scan is ${base.status}. `}
          {headWeak && `The later scan is ${head.status}. `}
          Changes against an incomplete scan may be missing, so the results below are less certain.
        </p>
      )}

      <div className="flex flex-wrap gap-6 text-sm">
        <p>
          Earlier scan: <ScanStatus status={base.status} /> · risk {base.riskScore ?? '–'}
        </p>
        <p>
          Later scan: <ScanStatus status={head.status} /> · risk {head.riskScore ?? '–'}
        </p>
        <p>
          Risk change:{' '}
          {result.riskDelta === null
            ? 'not available (a scan failed or is still running)'
            : result.riskDelta > 0
              ? `up ${result.riskDelta}`
              : result.riskDelta < 0
                ? `down ${Math.abs(result.riskDelta)}`
                : 'no change'}
        </p>
      </div>

      <CategoryList
        title="Not checked in one of the scans"
        description="These could not be placed. Neither new nor fixed is claimed for them."
        category={categories.notChecked}
        renderItem={(item) => (
          <>
            <span className="font-mono">{item.packageName}</span> –{' '}
            {GAP_REASON[item.reason] ?? 'Not checked.'}
          </>
        )}
      />
      <CategoryList
        title="New in the later scan"
        description="Found in the later scan, and the earlier scan did check this package."
        category={categories.new}
        renderItem={(item) => <span className="font-mono">{item.packageName}</span>}
      />
      <CategoryList
        title="Resolved since the earlier scan"
        description="Found in the earlier scan, and the later scan checked this package and did not find it."
        category={categories.resolved}
        renderItem={(item) => <span className="font-mono">{item.packageName}</span>}
      />
      <CategoryList
        title="Severity changed"
        description="Still found, with a different severity."
        category={categories.severityChanged}
        renderItem={(item) => (
          <>
            <span className="font-mono">{item.packageName}</span>:{' '}
            <SeverityBadge severity={item.fromSeverity} /> to{' '}
            <SeverityBadge severity={item.toSeverity} />
          </>
        )}
      />
      <CategoryList
        title="Unchanged"
        description="Found in both scans with the same severity."
        category={categories.unchanged}
        renderItem={(item) => <span className="font-mono">{item.packageName}</span>}
      />
    </div>
  );
}

export default function ComparePage() {
  const { projectId } = useParams();
  const { token } = useAuth();
  const [params, setParams] = useSearchParams();
  const [refresh, setRefresh] = useState(0);

  const scans = useAsyncData(
    () => listScans(token, projectId, { limit: 100 }).then((data) => data.items),
    [token, projectId, refresh],
  );

  const items = scans.data ?? [];
  // Without a choice in the URL, compare the newest scan with the one before it.
  const head = params.get('head') ?? items[0]?.id ?? '';
  const base = params.get('base') ?? items[1]?.id ?? '';
  const ready = Boolean(base && head && base !== head);

  const result = useAsyncData(
    () => (ready ? compareScans(token, projectId, base, head) : Promise.resolve(null)),
    [token, projectId, base, head, ready],
  );

  function choose(which, value) {
    const next = new URLSearchParams(params);
    next.set(which, value);
    setParams(next);
  }

  if (scans.error) {
    return (
      <div className="space-y-4">
        <Link to={`/projects/${projectId}`} className="text-sm underline underline-offset-2">
          Back to project
        </Link>
        <ErrorState message={messageFor(scans.error)} onRetry={() => setRefresh((n) => n + 1)} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link to={`/projects/${projectId}`} className="text-sm underline underline-offset-2">
        Back to project
      </Link>
      <h1 className="text-xl font-semibold">Compare scans</h1>

      <SkeletonHandoff loading={scans.loading} skeleton={<Skeleton lines={2} />}>
        {items.length < 2 ? (
          <p className="rounded bg-slate-100 p-4 text-sm">
            Compare needs two scans of this project. Run another scan from the project page first.
          </p>
        ) : (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <ScanPicker
                id="compare-base"
                label="Earlier scan"
                value={base}
                items={items}
                onChange={(v) => choose('base', v)}
              />
              <ScanPicker
                id="compare-head"
                label="Later scan"
                value={head}
                items={items}
                onChange={(v) => choose('head', v)}
              />
            </div>

            {base === head && (
              <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
                Choose two different scans to compare.
              </p>
            )}

            <SkeletonHandoff loading={result.loading && ready} skeleton={<Skeleton lines={4} />}>
              {result.error ? (
                <ErrorState message={messageFor(result.error)} onRetry={result.reload} />
              ) : (
                result.data && <ComparisonResult result={result.data} />
              )}
            </SkeletonHandoff>
          </div>
        )}
      </SkeletonHandoff>
    </div>
  );
}

function ScanPicker({ id, label, value, items, onChange }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded border border-slate-300 bg-white p-2 text-sm"
      >
        {items.map((scan) => (
          <option key={scan.id} value={scan.id}>
            {scanLabel(scan)}
          </option>
        ))}
      </select>
    </div>
  );
}
