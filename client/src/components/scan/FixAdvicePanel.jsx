import { useState } from 'react';
import { getFixAdvice } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useAsyncData } from '../../hooks/useAsyncData.js';
import { copyText } from '../../lib/clipboard.js';
import { messageFor } from '../../lib/errors.js';
import { MaliciousBadge } from './SeverityBadge.jsx';
import { Skeleton, SkeletonHandoff } from '../ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../ui/StateViews.jsx';

const REASON_TEXT = {
  'no-fixed-version': 'The advisory names no fixed version, so no version is suggested.',
  'no-safe-version': 'No known version is safe according to the advisories, so none is suggested.',
  'invalid-name': 'The package name is not valid, so no command is given.',
  'unverifiable-ranges':
    'The advisory version ranges could not be read, so no version is suggested.',
  'advisories-not-read':
    'Some advisories for this package could not be read, so no version is suggested. Run the scan again for a complete answer.',
};

export function adviceText(item) {
  if (item.action === 'none') {
    return REASON_TEXT[item.reason] ?? 'No suggestion for this package.';
  }
  if (item.action === 'remove') {
    return 'Remove this package. No safe version is suggested for a malicious package.';
  }
  return item.dependency === 'direct'
    ? `Upgrade to ${item.suggestedVersion}.`
    : `Upgrade to ${item.suggestedVersion} through an override.`;
}

function parentName(parent) {
  if (!parent) return null;
  return typeof parent === 'string' ? parent : (parent.name ?? null);
}

function CopyBlock({ label, text }) {
  const [state, setState] = useState(null);

  async function copy() {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <code className="break-all rounded bg-slate-100 px-2 py-1 text-sm">{text}</code>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${label}`}
        className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
      >
        Copy
      </button>
      {state === 'copied' && (
        <span role="status" className="text-sm">
          Copied.
        </span>
      )}
      {state === 'failed' && (
        <span role="status" className="text-sm">
          Copy did not work. Select the text and copy it yourself.
        </span>
      )}
    </div>
  );
}

function AdviceItem({ item }) {
  const parent = parentName(item.parent);
  const override = item.override;
  return (
    <li className="space-y-2 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono font-semibold">{item.packageName}</h3>
        {item.malicious && <MaliciousBadge />}
        <span className="text-slate-600">
          Installed {item.installed.join(', ')} ·{' '}
          {item.dependency === 'direct' ? 'direct' : 'indirect'}
        </span>
      </div>
      <p>{adviceText(item)}</p>

      {item.action === 'upgrade' && item.dependency === 'direct' && item.command && (
        <CopyBlock label="install command" text={item.command} />
      )}
      {item.action === 'upgrade' && item.dependency !== 'direct' && override && (
        <>
          <p>
            Add this to the <span className="font-mono">overrides</span> section of package.json,
            then test the project before relying on it.
            {parent ? ` It is pulled in by ${parent}.` : ''}
          </p>
          <CopyBlock label="override" text={`"${override.name}": "${override.version}"`} />
        </>
      )}
      {item.action === 'remove' && item.dependency === 'direct' && item.command && (
        <CopyBlock label="remove command" text={item.command} />
      )}
      {item.action === 'remove' && item.dependency !== 'direct' && (
        <p>
          {parent
            ? `Remove ${parent}, which pulls this package in.`
            : 'Remove the package that pulls this in.'}
        </p>
      )}

      {item.majorChange && (
        <p className="text-amber-950">
          This is a major version change. Expect breaking changes and test before deploying.
        </p>
      )}
      {item.advisories?.length > 0 && (
        <p className="text-slate-600">Advisories: {item.advisories.join(', ')}</p>
      )}
    </li>
  );
}

export function FixAdvicePanel({ projectId, scanId }) {
  const { token } = useAuth();
  const advice = useAsyncData(
    () => getFixAdvice(token, projectId, scanId),
    [token, projectId, scanId],
  );

  return (
    <section aria-labelledby="fix-heading" className="space-y-3">
      <h2 id="fix-heading" className="text-lg font-medium">
        Fix advice
      </h2>
      <p role="note" className="rounded bg-slate-100 p-3 text-sm">
        {advice.data?.disclaimer ??
          'Based on known advisories only. A suggested version is not guaranteed safe.'}
      </p>
      {advice.error ? (
        <ErrorState message={messageFor(advice.error)} onRetry={advice.reload} />
      ) : (
        <SkeletonHandoff loading={advice.loading} skeleton={<Skeleton lines={3} />}>
          {advice.data?.items.length ? (
            <ul className="divide-y divide-slate-200 rounded-lg bg-white shadow-sm">
              {advice.data.items.map((item) => (
                <AdviceItem key={item.packageName} item={item} />
              ))}
            </ul>
          ) : (
            <EmptyState title="No fixes to suggest">
              This scan has no vulnerable packages to fix. It does not show that nothing else is
              wrong.
            </EmptyState>
          )}
        </SkeletonHandoff>
      )}
    </section>
  );
}
