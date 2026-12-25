import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExportButtons } from './ExportButtons.jsx';
import { renderPage, TOKEN, USER } from '../../test/helpers.jsx';

const EXPORT_PATH = '/api/projects/p1/scans/s1/export';

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// Answers the signed-in check and hands every other request to `onExport`.
function stubFetch(onExport) {
  const calls = [];
  const fetchMock = vi.fn(async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/api/auth/me')) return json(200, { user: USER });
    return onExport(String(url), init);
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const fileResponse = (filename, type) =>
  new Response('report body', {
    status: 200,
    headers: {
      'content-type': type,
      'content-disposition': `attachment; filename="${filename}"`,
    },
  });

let saved;

beforeEach(() => {
  localStorage.clear();
  saved = [];
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
    saved.push({ download: this.download, href: this.href });
  });
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
});

const exportButtons = () => <ExportButtons projectId="p1" scanId="s1" />;
const markdownButton = () => screen.getByRole('button', { name: /Export Markdown/ });
const csvButton = () => screen.getByRole('button', { name: /Export CSV/ });

describe('ExportButtons', () => {
  it('downloads Markdown with the auth header, never a token in the URL, and the server filename', async () => {
    const calls = stubFetch((url) => {
      expect(url).toContain(`${EXPORT_PATH}?format=md`);
      return fileResponse('depguard-shop-s1.md', 'text/markdown; charset=utf-8');
    });
    renderPage(exportButtons(), { path: '/projects' });

    fireEvent.click(markdownButton());

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ download: 'depguard-shop-s1.md', href: 'blob:test' });
    const exportCall = calls.find((call) => call.url.includes(EXPORT_PATH));
    expect(exportCall.init.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(exportCall.url).not.toContain(TOKEN);
    expect(exportCall.url).not.toMatch(/token=/i);
  });

  it('downloads CSV when the CSV button is pressed', async () => {
    const calls = stubFetch(() => fileResponse('depguard-shop-s1.csv', 'text/csv; charset=utf-8'));
    renderPage(exportButtons(), { path: '/projects' });

    fireEvent.click(csvButton());

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].download).toBe('depguard-shop-s1.csv');
    expect(calls.some((call) => call.url.includes(`${EXPORT_PATH}?format=csv`))).toBe(true);
  });

  it('shows a busy label and disables both buttons while an export runs', async () => {
    stubFetch(() => new Promise(() => {}));
    renderPage(exportButtons(), { path: '/projects' });

    fireEvent.click(markdownButton());

    expect((await screen.findByRole('status')).textContent).toContain('Exporting...');
    expect(markdownButton().disabled).toBe(true);
    expect(markdownButton().getAttribute('aria-busy')).toBe('true');
    expect(csvButton().disabled).toBe(true);
    expect(saved).toHaveLength(0);
  });

  it('explains a 404 in plain words', async () => {
    stubFetch(() => json(404, { error: { code: 'NOT_FOUND', message: 'Route not found' } }));
    renderPage(exportButtons(), { path: '/projects' });

    fireEvent.click(csvButton());

    expect((await screen.findByRole('alert')).textContent).toContain(
      'That was not found. It may have been deleted.',
    );
    expect(saved).toHaveLength(0);
    expect(csvButton().disabled).toBe(false);
  });

  it('explains a network failure in plain words', async () => {
    stubFetch(() => {
      throw new TypeError('Failed to fetch');
    });
    renderPage(exportButtons(), { path: '/projects' });

    fireEvent.click(markdownButton());

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not reach the server. Check your connection and try again.',
    );
  });
});
