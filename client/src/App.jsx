import { useEffect, useState } from 'react';
import { fetchHealth } from './api/health.js';

export default function App() {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  useEffect(() => {
    let cancelled = false;

    fetchHealth()
      .then((data) => {
        if (!cancelled) setState({ status: 'success', data, error: null });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', data: null, error: err.message });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <section className="w-full max-w-md rounded-lg bg-white p-6 shadow">
        <h1 className="text-2xl font-semibold text-slate-900">DepGuard</h1>
        <h2 className="mt-1 text-sm text-slate-500">Server health</h2>

        {state.status === 'loading' && (
          <p className="mt-6 text-slate-600" role="status">
            Checking server...
          </p>
        )}

        {state.status === 'error' && (
          <div
            className="mt-6 rounded border border-red-200 bg-red-50 p-4 text-red-700"
            role="alert"
          >
            <p className="font-medium">Could not reach the server</p>
            <p className="mt-1 text-sm">{state.error}</p>
          </div>
        )}

        {state.status === 'success' && (
          <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
            <dt className="text-slate-500">Status</dt>
            <dd className="font-medium text-slate-900">{state.data.status}</dd>
            <dt className="text-slate-500">Server</dt>
            <dd className="font-medium text-slate-900">{state.data.server}</dd>
            <dt className="text-slate-500">Database</dt>
            <dd className="font-medium text-slate-900">{state.data.db}</dd>
          </dl>
        )}
      </section>
    </main>
  );
}
