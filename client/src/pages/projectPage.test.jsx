import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ProjectPage from './ProjectPage.jsx';
import { mockApi, renderPage, signedInRoutes } from '../test/helpers.jsx';

const PROJECT = {
  id: 'p1',
  name: 'Storefront',
  description: 'Web shop',
  createdAt: '2026-12-23T10:00:00Z',
  updatedAt: '2026-12-23T10:00:00Z',
};

const UPLOAD = {
  id: 'u1',
  projectId: 'p1',
  sourceType: 'packageJson',
  approximate: true,
  counts: { total: 4, direct: 2, transitive: 2, dev: 0, optional: 0, skipped: 0 },
  createdAt: '2026-12-24T09:00:00.000Z',
};

const HISTORY = {
  items: [
    {
      scanId: 's1',
      uploadId: 'u1',
      status: 'completed',
      approximate: true,
      startedAt: '2026-12-24T09:00:00.000Z',
      finishedAt: '2026-12-24T09:00:04.000Z',
      riskScore: 30,
      riskDelta: null,
      vulnerabilities: 1,
      vulnerablePackages: 1,
    },
    {
      scanId: 's2',
      uploadId: 'u1',
      status: 'partial',
      approximate: true,
      startedAt: '2026-12-24T10:00:00.000Z',
      finishedAt: '2026-12-24T10:00:04.000Z',
      riskScore: 40,
      riskDelta: 10,
      vulnerabilities: 2,
      vulnerablePackages: 2,
    },
  ],
};

const PAGE_PATH = '/projects/p1';
const BASE_ROUTES = {
  ...signedInRoutes,
  'GET /api/projects/p1': [200, { project: PROJECT }],
  'GET /api/projects/p1/uploads': [200, { items: [UPLOAD], page: 1, limit: 10, total: 1 }],
  'GET /api/projects/p1/history': [200, HISTORY],
};

function packageJsonFile(name = 'package.json') {
  return new File(['{"dependencies":{"lodash":"^4.17.0"}}'], name, {
    type: 'application/json',
  });
}

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('project page', () => {
  it('shows the project, its uploads and the history with approximate notes', async () => {
    mockApi(BASE_ROUTES);
    renderPage(<ProjectPage />, { path: PAGE_PATH });

    expect(await screen.findByRole('heading', { name: 'Storefront' })).toBeTruthy();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Up 10')).toBeTruthy();
    expect(within(table).getByText('Completed')).toBeTruthy();
    expect(within(table).getByText('Incomplete')).toBeTruthy();
    expect(screen.getAllByText('Approximate').length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: /Risk score trend over 2 scans/ })).toBeTruthy();
  });

  it('shows an empty history when the project has no scans', async () => {
    mockApi({
      ...BASE_ROUTES,
      'GET /api/projects/p1/history': [200, { items: [] }],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    expect(await screen.findByText('No scans yet')).toBeTruthy();
  });

  it('shows a not-found message when the project does not exist', async () => {
    mockApi({
      ...signedInRoutes,
      'GET /api/projects/p1': [404, { error: { code: 'NOT_FOUND', message: 'Project not found' } }],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    expect(await screen.findByText('That was not found. It may have been deleted.')).toBeTruthy();
  });
});

describe('upload', () => {
  it('refuses a file that is not package.json or package-lock.json, with no request', async () => {
    const { calls } = mockApi(BASE_ROUTES);
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.change(screen.getByLabelText('Package files'), {
      target: { files: [packageJsonFile('notes.txt')] },
    });

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('"notes.txt" is not accepted');
    expect(calls.some((call) => call.key === 'POST /api/projects/p1/uploads')).toBe(false);
  });

  it('sends the chosen package.json under the packageJson field', async () => {
    const { calls } = mockApi({
      ...BASE_ROUTES,
      'POST /api/projects/p1/uploads': [201, { upload: { ...UPLOAD, id: 'u2' } }],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.change(screen.getByLabelText('Package files'), {
      target: { files: [packageJsonFile()] },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Upload' }));

    expect(await screen.findByText(/Uploaded 4 dependencies/)).toBeTruthy();
    await waitFor(() => {
      const post = calls.find((call) => call.key === 'POST /api/projects/p1/uploads');
      expect(post).toBeTruthy();
      expect(post.init.body).toBeInstanceOf(FormData);
      expect(post.init.body.get('packageJson').name).toBe('package.json');
      expect(post.init.headers?.['Content-Type']).toBeUndefined();
    });
  });

  it('shows the 5 MB message when the server refuses a file as too large', async () => {
    mockApi({
      ...BASE_ROUTES,
      'POST /api/projects/p1/uploads': [
        413,
        { error: { code: 'FILE_TOO_LARGE', message: 'File too large' } },
      ],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.change(screen.getByLabelText('Package files'), {
      target: { files: [packageJsonFile()] },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Upload' }));

    expect(
      await screen.findByText('That file is too large. Each file must be 5 MB or smaller.'),
    ).toBeTruthy();
  });
});

describe('scan', () => {
  it('shows a scan-limit message on 429 without a retry loop', async () => {
    mockApi({
      ...BASE_ROUTES,
      'POST /api/projects/p1/uploads/u1/scans': [
        429,
        { error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
      ],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.click(screen.getByRole('button', { name: /^Scan upload from/ }));

    expect(
      await screen.findByText('You have reached the scan limit for now. Try again later.'),
    ).toBeTruthy();
  });

  it('shows the finished scan with a link to it, and says when it is incomplete', async () => {
    mockApi({
      ...BASE_ROUTES,
      'POST /api/projects/p1/uploads/u1/scans': [
        201,
        { scan: { id: 's3', status: 'partial', riskScore: 20 } },
      ],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.click(screen.getByRole('button', { name: /^Scan upload from/ }));

    const finished = await screen.findByText(/Scan finished/);
    expect(finished.textContent).toContain('Incomplete');
    expect(screen.getByRole('link', { name: 'View the scan' }).getAttribute('href')).toBe(
      '/projects/p1/scans/s3',
    );
  });
});

describe('delete upload', () => {
  it('asks first and sends nothing when cancelled', async () => {
    const { calls } = mockApi(BASE_ROUTES);
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.click(screen.getByRole('button', { name: /^Delete upload from/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(calls.some((call) => call.init.method === 'DELETE')).toBe(false);
  });

  it('deletes the upload once confirmed', async () => {
    const { calls } = mockApi({
      ...BASE_ROUTES,
      'DELETE /api/projects/p1/uploads/u1': [204, null],
    });
    renderPage(<ProjectPage />, { path: PAGE_PATH });
    await screen.findByRole('heading', { name: 'Storefront' });

    fireEvent.click(screen.getByRole('button', { name: /^Delete upload from/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete upload' }));

    expect(await screen.findByText(/Upload deleted/)).toBeTruthy();
    expect(calls.some((call) => call.key === 'DELETE /api/projects/p1/uploads/u1')).toBe(true);
  });
});
