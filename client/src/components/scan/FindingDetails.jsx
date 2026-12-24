import { ApproximateNote } from './ApproximateNote.jsx';
import { MaliciousBadge, SeverityBadge } from './SeverityBadge.jsx';
import { safeHttpUrl } from '../../lib/safeUrl.js';

const STATUS_TEXT = { open: 'Open', fixed: 'Fixed', ignored: 'Ignored' };

const SIGNAL_TEXT = {
  'new-release': 'Published within the last 30 days',
  'low-downloads': 'Fewer than 1000 downloads last week',
  deprecated: 'Marked deprecated by npm',
  'unknown-package': 'Not on the public npm registry',
};

// Everything the API knows about one finding. Links are shown only when they are http or https.
export function FindingDetails({ finding, headingRef }) {
  const isMalicious = finding.malicious === true;
  return (
    <article
      aria-labelledby="finding-title"
      className="space-y-4 rounded-lg bg-white p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="finding-title" ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
          {finding.packageName}
        </h3>
        {isMalicious ? (
          <MaliciousBadge />
        ) : (
          finding.kind === 'vulnerability' && <SeverityBadge severity={finding.severity} />
        )}
      </div>

      {isMalicious && (
        <div
          role="alert"
          className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900"
        >
          <p className="font-semibold">Remove this package.</p>
          <p className="mt-1">
            The advisory marks it as malicious, and its install scripts can run on developer
            machines. No safe version is suggested for a malicious package.
          </p>
        </div>
      )}

      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-slate-600">Installed</dt>
        <dd className="font-mono">{finding.versions.join(', ')}</dd>
        <dt className="text-slate-600">Dependency</dt>
        <dd>
          {finding.direct ? 'Direct' : 'Indirect'}
          {finding.dev ? ', development only' : ''}
        </dd>
        <dt className="text-slate-600">Status</dt>
        <dd>
          {STATUS_TEXT[finding.status] ?? finding.status}
          {finding.reopened && ' (reopened after a rescan)'}
          {finding.escalated && ' (changed since it was ignored)'}
        </dd>
        <dt className="text-slate-600">Risk score</dt>
        <dd>{finding.score} of 100</dd>
        {finding.kind === 'vulnerability' && (
          <>
            <dt className="text-slate-600">Advisory</dt>
            <dd className="font-mono">{finding.osvId}</dd>
            {finding.aliases?.length > 0 && (
              <>
                <dt className="text-slate-600">Also known as</dt>
                <dd className="font-mono">{finding.aliases.join(', ')}</dd>
              </>
            )}
            <dt className="text-slate-600">Severity source</dt>
            <dd>{finding.severitySource}</dd>
          </>
        )}
        {finding.kind === 'signal' && (
          <>
            <dt className="text-slate-600">npm signal</dt>
            <dd>{SIGNAL_TEXT[finding.signalKind] ?? finding.signalKind}</dd>
          </>
        )}
      </dl>

      {finding.summary && <p className="text-sm">{finding.summary}</p>}
      {finding.detail && <p className="text-sm text-slate-700">{finding.detail}</p>}

      {finding.kind === 'vulnerability' && !isMalicious && (
        <p className="text-sm">
          {finding.fixedVersions?.length > 0
            ? `The advisory names ${finding.fixedVersions.join(', ')} as fixed. Suggested versions are based on known advisories only.`
            : 'The advisory does not name a fixed version.'}
        </p>
      )}

      {finding.references?.length > 0 && (
        <div>
          <h4 className="text-sm font-medium">Advisory links</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {finding.references.map((ref) => {
              const href = safeHttpUrl(ref.url);
              return (
                <li key={ref.url}>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      {ref.type ?? 'Reference'} (opens in a new tab)
                    </a>
                  ) : (
                    <span className="break-all">{String(ref.url)} (not a web link)</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ApproximateNote approximate={finding.approximate} />
    </article>
  );
}
