import { useCallback, useEffect, useState } from 'react';

// Loads data with load() whenever deps change. Stale answers are ignored, and reload() runs the
// load again. The previous data stays on screen while a reload is in progress.
export function useAsyncData(load, deps) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ loading: true, data: null, error: null });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    load().then(
      (data) => {
        if (!cancelled) setState({ loading: false, data, error: null });
      },
      (error) => {
        if (!cancelled) setState((s) => ({ loading: false, data: s.data, error }));
      },
    );
    return () => {
      cancelled = true;
    };
    // deps is supplied by the caller; the list of dependencies is theirs to name.
  }, [...deps, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
