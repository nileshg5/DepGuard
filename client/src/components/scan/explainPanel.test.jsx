import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExplainPanel } from './ExplainPanel.jsx';
import { mockApi, renderPage, signedInRoutes, TOKEN } from '../../test/helpers.jsx';

const KEY = 'POST /api/projects/p1/scans/s1/findings/f1/explain';
const FINDING = { id: 'f1', packageName: 'minimist', kind: 'vulnerability' };
const ANSWER = {
  explanation: {
    text: 'Attackers can pollute objects through minimist. Your 1.2.5 install is affected.',
    model: 'openai/gpt-oss-120b',
    generatedAt: '2026-12-24T10:00:00.000Z',
    cached: false,
  },
  disclaimer: 'AI-generated and may be wrong. The fix advice is the source of truth.',
};

const panel = () => <ExplainPanel projectId="p1" scanId="s1" finding={FINDING} />;
const errorBody = (code, message) => ({ error: { code, message } });

beforeEach(() => localStorage.clear());
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('ExplainPanel', () => {
  it('shows the answer as text, labelled AI-generated and possibly wrong', async () => {
    mockApi({
      ...signedInRoutes,
      [KEY]: [200, ANSWER],
    });
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    expect(await screen.findByText(ANSWER.explanation.text)).toBeTruthy();
    expect(screen.getByText('AI-generated, may be wrong.')).toBeTruthy();
    expect(screen.getByText(/The fix advice is the source of truth/)).toBeTruthy();
  });

  it('renders the answer as plain text, never as HTML', async () => {
    mockApi({
      ...signedInRoutes,
      [KEY]: [
        200,
        {
          ...ANSWER,
          explanation: { ...ANSWER.explanation, text: '<img src=x onerror=alert(1)> risk' },
        },
      ],
    });
    const { container } = renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    expect(await screen.findByText('<img src=x onerror=alert(1)> risk')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });

  it('says when the answer was saved earlier', async () => {
    mockApi({
      ...signedInRoutes,
      [KEY]: [200, { ...ANSWER, explanation: { ...ANSWER.explanation, cached: true } }],
    });
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    expect(await screen.findByText('This answer was saved earlier.')).toBeTruthy();
  });

  it('shows the busy label and a skeleton, and disables the button, while it waits', async () => {
    let finish;
    vi.stubGlobal(
      'fetch',
      vi.fn((url) => {
        if (String(url).includes('/explain')) {
          return new Promise((resolve) => {
            finish = () =>
              resolve(
                new Response(JSON.stringify(ANSWER), {
                  status: 200,
                  headers: { 'content-type': 'application/json' },
                }),
              );
          });
        }
        return Promise.resolve(
          new Response(JSON.stringify({ user: { id: 'u1', name: 'Ada', email: 'a@e.com' } }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }),
    );
    localStorage.setItem('depguard.token', TOKEN);
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    const busy = await screen.findByRole('button', { name: /Asking AI/ });
    expect(busy.disabled).toBe(true);
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText(ANSWER.explanation.text)).toBeNull();

    finish();
    expect(await screen.findByText(ANSWER.explanation.text)).toBeTruthy();
  });

  it('for a server that is not set up: says so, and offers no retry', async () => {
    mockApi({
      ...signedInRoutes,
      [KEY]: [503, errorBody('AI_NOT_CONFIGURED', 'not set up')],
    });
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('AI explanations are not set up on this server.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('for a timeout: says so, and a retry asks again and shows the answer', async () => {
    const { calls } = mockApi({
      ...signedInRoutes,
      [KEY]: (() => {
        let first = true;
        return () => {
          if (first) {
            first = false;
            return [504, errorBody('AI_TIMEOUT', 'slow')];
          }
          return [200, ANSWER];
        };
      })(),
    });
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));
    expect(await screen.findByText('The AI service took too long. Try again.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText(ANSWER.explanation.text)).toBeTruthy();
    expect(calls.filter((c) => c.key === KEY)).toHaveLength(2);
  });

  it('for a busy Groq (429): says to try later', async () => {
    mockApi({
      ...signedInRoutes,
      [KEY]: [429, errorBody('AI_RATE_LIMITED', 'busy')],
    });
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    expect(await screen.findByText('Too many explanations for now. Try again later.')).toBeTruthy();
  });

  it('for an unusable answer (502): says so, and offers a retry', async () => {
    mockApi({
      ...signedInRoutes,
      [KEY]: [502, errorBody('AI_BAD_RESPONSE', 'bad')],
    });
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    expect(
      await screen.findByText('The AI service did not give a usable answer. Try again.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('for a network failure: says the server could not be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/explain')) throw new TypeError('fetch failed');
        return new Response(JSON.stringify({ user: { id: 'u1', name: 'Ada', email: 'a@e.com' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    localStorage.setItem('depguard.token', TOKEN);
    renderPage(panel(), { path: '/projects' });

    fireEvent.click(await screen.findByRole('button', { name: 'Explain this risk' }));

    expect(await screen.findByText(/Could not reach the server/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy());
  });
});
