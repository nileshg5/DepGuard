import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, setUnauthorizedHandler } from '../api/client.js';
import { fetchMe, login, register } from '../api/endpoints.js';
import { messageFor, SESSION_EXPIRED_MESSAGE } from '../lib/errors.js';
import { clearStoredToken, getStoredToken, storeToken } from './storage.js';

const AuthContext = createContext(null);

// status: 'checking' (validating a stored token), 'signedIn' or 'signedOut'.
// notice: a sentence to show on the sign-in page (session expired, connection problem), or null.
export function AuthProvider({ children }) {
  const [state, setState] = useState(() => {
    const token = getStoredToken();
    return { status: token ? 'checking' : 'signedOut', token, user: null, notice: null };
  });

  const endSession = useCallback((notice) => {
    clearStoredToken();
    setState({ status: 'signedOut', token: null, user: null, notice });
  }, []);

  // Any request that carried the token and got a 401 ends the session.
  useEffect(() => {
    setUnauthorizedHandler(() => endSession(SESSION_EXPIRED_MESSAGE));
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  // Check a stored token once on load. A 401 means it expired; any other failure keeps the token
  // so that a reload can try again.
  useEffect(() => {
    if (state.status !== 'checking') return undefined;
    let cancelled = false;
    fetchMe(state.token)
      .then(({ user }) => {
        if (!cancelled) setState((s) => ({ ...s, status: 'signedIn', user }));
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          endSession(SESSION_EXPIRED_MESSAGE);
        } else {
          setState({
            status: 'signedOut',
            token: state.token,
            user: null,
            notice: messageFor(err),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [state.status, state.token, endSession]);

  const accept = useCallback((data) => {
    storeToken(data.token);
    setState({ status: 'signedIn', token: data.token, user: data.user, notice: null });
  }, []);

  const signIn = useCallback(
    async (email, password) => accept(await login({ email, password })),
    [accept],
  );
  const signUp = useCallback(async (fields) => accept(await register(fields)), [accept]);
  const signOut = useCallback(() => endSession(null), [endSession]);

  const value = useMemo(
    () => ({
      status: state.status,
      token: state.token,
      user: state.user,
      notice: state.notice,
      signIn,
      signUp,
      signOut,
    }),
    [state, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
