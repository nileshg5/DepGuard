import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';

// Protects a route. Signed-out visitors go to sign-in and come back here afterwards.
export function RequireAuth({ children }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'checking') {
    return (
      <p role="status" className="p-6 text-slate-600">
        Checking your session...
      </p>
    );
  }
  if (status !== 'signedIn') {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return children;
}
