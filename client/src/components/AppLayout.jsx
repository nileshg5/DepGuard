import { Link, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';

export default function AppLayout() {
  const { user, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link to="/projects" className="font-semibold">
              DepGuard
            </Link>
            <nav aria-label="Main">
              <Link to="/projects" className="text-sm text-slate-700 hover:text-slate-900">
                Projects
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-3 text-sm">
            {user?.name && <span className="text-slate-600">{user.name}</span>}
            <button
              type="button"
              onClick={signOut}
              className="rounded border border-slate-300 bg-white px-3 py-1 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
