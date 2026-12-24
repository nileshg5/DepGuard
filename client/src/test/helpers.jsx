import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '../auth/AuthContext.jsx';

export const TOKEN = 'jwt-test-token';
export const USER = {
  id: 'u1',
  name: 'Ada',
  email: 'ada@example.com',
  createdAt: '2026-12-23T10:00:00Z',
};

// Replaces fetch with a table keyed by "METHOD /path". A value is [status, body] or a function of
// the request init returning that. Unlisted routes answer 404, so a test sees a missing mock.
export function mockApi(routes) {
  const calls = [];
  const fetchMock = vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, init, search: new URL(url).search });
    const route = routes[key];
    if (!route) {
      return new Response(
        JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Route not found' } }),
        {
          status: 404,
          headers: { 'content-type': 'application/json' },
        },
      );
    }
    const [status, body] = typeof route === 'function' ? route(init) : route;
    return new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

export const signedInRoutes = { 'GET /api/auth/me': [200, { user: USER }] };

// Renders one page inside the router and auth context, with a stored token.
export function renderPage(element, { path = '/projects' } = {}) {
  localStorage.setItem('depguard.token', TOKEN);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <Routes>
          <Route path="/projects" element={element} />
          <Route path="/projects/:projectId" element={element} />
          <Route path="/projects/:projectId/scans/:scanId" element={element} />
          <Route path="/projects/:projectId/compare" element={element} />
          <Route path="/login" element={<p>Sign-in page</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}
