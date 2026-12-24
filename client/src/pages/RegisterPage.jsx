import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { afterSignInPath } from '../auth/paths.js';
import { messageFor } from '../lib/errors.js';

export default function RegisterPage() {
  const { status, signUp } = useAuth();
  const location = useLocation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (status === 'signedIn') {
    return <Navigate to={afterSignInPath(location.state?.from)} replace />;
  }

  async function onSubmit(event) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await signUp({ name: name.trim(), email: email.trim(), password });
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto mt-10 max-w-sm rounded-lg bg-white p-6 shadow">
      <h1 className="text-xl font-semibold text-slate-900">Create account</h1>

      <form className="mt-4 space-y-4" onSubmit={onSubmit} noValidate>
        <div>
          <label htmlFor="register-name" className="block text-sm font-medium text-slate-800">
            Name
          </label>
          <input
            id="register-name"
            autoComplete="name"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="register-email" className="block text-sm font-medium text-slate-800">
            Email
          </label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="register-password" className="block text-sm font-medium text-slate-800">
            Password
          </label>
          <p id="register-password-hint" className="text-xs text-slate-600">
            8 to 72 bytes.
          </p>
          <input
            id="register-password"
            type="password"
            autoComplete="new-password"
            required
            aria-describedby="register-password-hint"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 px-3 py-2"
          />
        </div>

        {error && (
          <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="w-full rounded bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-60"
        >
          {busy ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <p className="mt-4 text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="underline">
          Sign in
        </Link>
      </p>
    </section>
  );
}
