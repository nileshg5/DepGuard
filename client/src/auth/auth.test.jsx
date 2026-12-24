import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import App from '../App.jsx';
import { request } from '../api/client.js';
import LoginPage from '../pages/LoginPage.jsx';
import { AuthProvider } from './AuthContext.jsx';
import { RequireAuth } from './RequireAuth.jsx';
import { afterSignInPath } from './paths.js';

const TOKEN = 'jwt-test-token';
const USER = { id: 'u1', name: 'Ada', email: 'ada@example.com', createdAt: '2026-12-23T10:00:00Z' };

// Replaces fetch. routes: { 'POST /api/auth/login': [status, body] | () => [status, body] }
function mockApi(routes) {
  const calls = [];
  const fetchMock = vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${new URL(url).pathname}`;
    calls.push({ key, init });
    const route = routes[key];
    if (!route)
      return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'x' } }), {
        status: 404,
      });
    const [status, body] = typeof route === 'function' ? route(init) : route;
    return new Response(body === null ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

const signedIn = { 'GET /api/auth/me': [200, { user: USER }] };

function renderApp(path = '/projects') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign-in and protected routes', () => {
  it('sends a signed-out visitor to sign-in', async () => {
    mockApi({});
    renderApp('/projects');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Projects' })).toBeNull();
  });

  it('signs in with trimmed credentials, stores the token and shows the projects page', async () => {
    const { calls } = mockApi({
      'POST /api/auth/login': [200, { user: USER, token: TOKEN }],
      ...signedIn,
    });
    renderApp('/projects');

    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: ' ada@example.com ' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'correct-horse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeTruthy();
    expect(localStorage.getItem('depguard.token')).toBe(TOKEN);
    const login = calls.find((c) => c.key === 'POST /api/auth/login');
    expect(JSON.parse(login.init.body)).toEqual({
      email: 'ada@example.com',
      password: 'correct-horse',
    });
  });

  it('shows the server message when sign-in is refused and stores nothing', async () => {
    mockApi({
      'POST /api/auth/login': [
        401,
        { error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } },
      ],
    });
    renderApp('/login');

    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'ada@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Invalid email or password');
    expect(localStorage.getItem('depguard.token')).toBeNull();
  });

  it('keeps a valid stored token across a reload', async () => {
    localStorage.setItem('depguard.token', TOKEN);
    mockApi(signedIn);
    renderApp('/projects');
    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull();
  });
});

describe('expired sessions', () => {
  it('returns to sign-in with a message when the stored token has expired', async () => {
    localStorage.setItem('depguard.token', TOKEN);
    mockApi({
      'GET /api/auth/me': [
        401,
        { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
      ],
    });
    renderApp('/projects');

    expect(await screen.findByText('Your session expired. Sign in again.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(localStorage.getItem('depguard.token')).toBeNull();
  });

  it('ends the session when a request made during use gets 401', async () => {
    localStorage.setItem('depguard.token', TOKEN);
    mockApi({
      ...signedIn,
      'GET /api/projects': [
        401,
        { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
      ],
    });

    function LoadProjects() {
      return (
        <button
          type="button"
          onClick={() => request('/api/projects', { token: TOKEN }).catch(() => {})}
        >
          Load projects
        </button>
      );
    }

    render(
      <MemoryRouter initialEntries={['/work']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/work"
              element={
                <RequireAuth>
                  <LoadProjects />
                </RequireAuth>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Load projects' }));

    expect(await screen.findByText('Your session expired. Sign in again.')).toBeTruthy();
    expect(localStorage.getItem('depguard.token')).toBeNull();
  });

  it('keeps the stored token and explains the problem when the server cannot be reached', async () => {
    localStorage.setItem('depguard.token', TOKEN);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    renderApp('/projects');

    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();
    expect(localStorage.getItem('depguard.token')).toBe(TOKEN);
  });
});

describe('sign-out and register', () => {
  it('signs out, clears the token and shows the sign-in page', async () => {
    localStorage.setItem('depguard.token', TOKEN);
    mockApi(signedIn);
    renderApp('/projects');

    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(localStorage.getItem('depguard.token')).toBeNull();
  });

  it('shows the conflict message when the email is already registered', async () => {
    mockApi({
      'POST /api/auth/register': [
        409,
        { error: { code: 'CONFLICT', message: 'Email already registered' } },
      ],
    });
    renderApp('/register');

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-enough-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Email already registered');
  });

  it('creates an account, stores the token and goes to projects', async () => {
    mockApi({
      'POST /api/auth/register': [201, { user: USER, token: TOKEN }],
      ...signedIn,
    });
    renderApp('/register');

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-enough-pass' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    });

    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeTruthy();
    expect(localStorage.getItem('depguard.token')).toBe(TOKEN);
  });
});

describe('afterSignInPath', () => {
  it('returns to an internal path the visitor was heading to', () => {
    expect(afterSignInPath('/projects/p1')).toBe('/projects/p1');
  });

  it('never redirects to another site or to nothing', () => {
    expect(afterSignInPath('https://evil.example/')).toBe('/projects');
    expect(afterSignInPath('//evil.example')).toBe('/projects');
    expect(afterSignInPath(undefined)).toBe('/projects');
  });
});
