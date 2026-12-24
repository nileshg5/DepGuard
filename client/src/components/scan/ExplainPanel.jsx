import { useEffect, useState } from 'react';
import { explainFinding } from '../../api/endpoints.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { explainErrorFor } from '../../lib/explain.js';
import { ProgressButton } from '../ui/ProgressButton.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';
import { ErrorState } from '../ui/StateViews.jsx';

// Asks the server for a plain-English explanation of one finding. The answer is shown as text only
// and is always labelled as AI-generated, because it can be wrong.
export function ExplainPanel({ projectId, scanId, finding }) {
  const { token } = useAuth();
  const [state, setState] = useState({ status: 'idle' });

  // A different finding starts again from nothing.
  useEffect(() => {
    setState({ status: 'idle' });
  }, [finding.id]);

  async function explain() {
    setState({ status: 'loading' });
    try {
      const data = await explainFinding(token, projectId, scanId, finding.id);
      setState({ status: 'done', ...data });
    } catch (err) {
      setState({ status: 'error', error: explainErrorFor(err) });
    }
  }

  const loading = state.status === 'loading';

  return (
    <section
      aria-labelledby="explain-heading"
      className="space-y-3 rounded-lg bg-white p-4 shadow-sm"
    >
      <h3 id="explain-heading" className="font-semibold">
        Explain this risk
      </h3>
      <ProgressButton type="button" busy={loading} busyLabel="Asking AI..." onClick={explain}>
        Explain this risk
      </ProgressButton>

      {loading && <Skeleton lines={3} />}

      {state.status === 'error' && (
        <ErrorState
          message={state.error.message}
          onRetry={state.error.retryable ? explain : undefined}
        />
      )}

      {state.status === 'done' && (
        <div className="space-y-2">
          <p className="rounded bg-amber-50 p-2 text-sm text-amber-950">
            <strong className="font-semibold">AI-generated, may be wrong.</strong> The fix advice is
            the source of truth.
          </p>
          <p className="text-sm">{state.explanation.text}</p>
          {state.explanation.cached && (
            <p className="text-xs text-slate-600">This answer was saved earlier.</p>
          )}
        </div>
      )}
    </section>
  );
}
