import { checkLabel } from '../../lib/reasons.js';

// The score and counts for one scan. The score is written out in words, not only as a number.
export function ScanSummary({ scan }) {
  const counts = scan.counts;
  const bySeverity = counts.bySeverity ?? {};
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section aria-labelledby="risk-heading" className="rounded-lg bg-white p-4 shadow-sm">
        <h2 id="risk-heading" className="text-sm font-medium text-slate-600">
          Risk score
        </h2>
        <p className="mt-1 text-3xl font-semibold">
          {scan.riskScore ?? '–'}
          <span className="ml-1 text-base font-normal text-slate-600">of 100</span>
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate-600">Packages</dt>
          <dd>{counts.packages}</dd>
          <dt className="text-slate-600">Direct</dt>
          <dd>{counts.direct}</dd>
          <dt className="text-slate-600">Vulnerable packages</dt>
          <dd>{counts.vulnerablePackages}</dd>
          <dt className="text-slate-600">Findings</dt>
          <dd>{counts.findings}</dd>
        </dl>
      </section>

      <section aria-labelledby="severity-heading" className="rounded-lg bg-white p-4 shadow-sm">
        <h2 id="severity-heading" className="text-sm font-medium text-slate-600">
          Vulnerabilities by severity
        </h2>
        <ul className="mt-3 space-y-1 text-sm">
          {['critical', 'high', 'medium', 'low', 'unknown'].map((level) => (
            <li key={level} className="flex justify-between">
              <span className="capitalize">{level}</span>
              <span className="font-medium">{bySeverity[level] ?? 0}</span>
            </li>
          ))}
        </ul>
        {counts.signals > 0 && (
          <p className="mt-3 text-sm text-slate-700">
            {counts.signals} npm signal{counts.signals === 1 ? '' : 's'} (for example new or rarely
            downloaded packages). These have no severity.
          </p>
        )}
      </section>

      <section
        aria-labelledby="coverage-heading"
        className="rounded-lg bg-white p-4 shadow-sm md:col-span-2"
      >
        <h2 id="coverage-heading" className="text-sm font-medium text-slate-600">
          What this scan checked
        </h2>
        <ul className="mt-3 space-y-2 text-sm">
          {(scan.coverage ?? []).map((item) => {
            const gaps = item.notChecked ?? [];
            return (
              <li key={item.check}>
                <span className="font-medium">{checkLabel(item.check)}:</span>{' '}
                {gaps.length === 0
                  ? item.status === 'ok'
                    ? 'checked for every package it covers'
                    : 'did not finish'
                  : `${gaps.length} not checked`}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
