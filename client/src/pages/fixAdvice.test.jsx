import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ScanPage from './ScanPage.jsx';
import { mockApi, renderPage, signedInRoutes } from '../test/helpers.jsx';

const PATH = '/projects/p1/scans/s1';
const DISCLAIMER = 'Based on known advisories only. A suggested version is not guaranteed safe.';

const SCAN = {
  id: 's1',
  projectId: 'p1',
  uploadId: 'u1',
  status: 'completed',
  riskScore: 40,
  approximate: false,
  counts: {
    packages: 9,
    direct: 4,
    vulnerablePackages: 2,
    findings: 0,
    vulnerabilities: 0,
    signals: 0,
    bySeverity: { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 },
  },
  coverage: [{ check: 'osv', status: 'ok', notChecked: [] }],
  error: null,
  startedAt: '2026-12-24T09:00:00.000Z',
  finishedAt: '2026-12-24T09:00:04.000Z',
  createdAt: '2026-12-24T09:00:00.000Z',
};

const DIRECT = {
  packageName: 'lodash',
  installed: ['4.17.15'],
  dependency: 'direct',
  action: 'upgrade',
  suggestedVersion: '4.17.21',
  majorChange: false,
  command: 'npm install lodash@4.17.21',
  override: null,
  parent: null,
  malicious: false,
  advisories: ['GHSA-35jh-r3h4-6jhm'],
  reason: null,
};

const TRANSITIVE = {
  packageName: 'minimist',
  installed: ['1.2.0'],
  dependency: 'transitive',
  action: 'upgrade',
  suggestedVersion: '1.2.6',
  majorChange: false,
  command: null,
  override: { name: 'minimist', version: '1.2.6', needsTesting: true },
  parent: { name: 'mkdirp' },
  malicious: false,
  advisories: ['GHSA-xvch-5gv4-984h'],
  reason: null,
};

const UNSAFE = {
  packageName: 'qs',
  installed: ['6.5.0'],
  dependency: 'direct',
  action: 'none',
  suggestedVersion: null,
  majorChange: false,
  command: null,
  override: null,
  parent: null,
  malicious: false,
  advisories: ['GHSA-aaaa-bbbb-cccc'],
  reason: 'advisories-not-read',
};

const MALICIOUS = {
  packageName: 'evil-pkg',
  installed: ['0.0.1'],
  dependency: 'direct',
  action: 'remove',
  suggestedVersion: null,
  majorChange: false,
  command: 'npm uninstall evil-pkg',
  override: null,
  parent: null,
  malicious: true,
  advisories: ['MAL-2026-1'],
  reason: null,
};

function routesWith(items) {
  return {
    ...signedInRoutes,
    'GET /api/projects/p1/scans/s1': [200, { scan: SCAN }],
    'GET /api/projects/p1/scans/s1/findings': [200, { items: [], page: 1, limit: 20, total: 0 }],
    'GET /api/projects/p1/scans/s1/fix-advice': [
      200,
      { scanId: 's1', disclaimer: DISCLAIMER, items },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn(async () => {}) },
  });
});
afterEach(() => {
  localStorage.clear();
  delete navigator.clipboard;
});

async function adviceSection() {
  await screen.findByRole('heading', { name: 'Fix advice' });
  return screen.getByRole('heading', { name: 'Fix advice' }).closest('section');
}

describe('fix advice', () => {
  it('always shows the disclaimer that suggestions are not guaranteed safe', async () => {
    mockApi(routesWith([DIRECT]));
    renderPage(<ScanPage />, { path: PATH });
    const section = await adviceSection();
    expect(await within(section).findByText(DISCLAIMER)).toBeTruthy();
  });

  it('copies the install command for a direct dependency', async () => {
    mockApi(routesWith([DIRECT]));
    renderPage(<ScanPage />, { path: PATH });
    const section = await adviceSection();

    expect(await within(section).findByText('npm install lodash@4.17.21')).toBeTruthy();
    fireEvent.click(within(section).getByRole('button', { name: 'Copy install command' }));

    expect(await within(section).findByText('Copied.')).toBeTruthy();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('npm install lodash@4.17.21');
  });

  it('gives an override and the parent for a transitive dependency, with no install command', async () => {
    mockApi(routesWith([TRANSITIVE]));
    renderPage(<ScanPage />, { path: PATH });
    const section = await adviceSection();

    expect(await within(section).findByText('"minimist": "1.2.6"')).toBeTruthy();
    expect(within(section).getByText(/pulled in by mkdirp/)).toBeTruthy();
    expect(within(section).queryByText(/npm install/)).toBeNull();
  });

  it('explains why no version is suggested, and gives no command', async () => {
    mockApi(routesWith([UNSAFE]));
    renderPage(<ScanPage />, { path: PATH });
    const section = await adviceSection();

    expect(
      await within(section).findByText(/Some advisories for this package could not be read/),
    ).toBeTruthy();
    expect(within(section).queryByRole('button', { name: /Copy/ })).toBeNull();
  });

  it('says a malicious package must be removed, with the uninstall command', async () => {
    mockApi(routesWith([MALICIOUS]));
    renderPage(<ScanPage />, { path: PATH });
    const section = await adviceSection();

    expect(await within(section).findByText('Malicious package')).toBeTruthy();
    expect(
      within(section).getByText(
        'Remove this package. No safe version is suggested for a malicious package.',
      ),
    ).toBeTruthy();
    expect(within(section).getByText('npm uninstall evil-pkg')).toBeTruthy();
  });

  it('says so plainly when the browser will not copy, and does not claim success', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) },
    });
    mockApi(routesWith([DIRECT]));
    renderPage(<ScanPage />, { path: PATH });
    const section = await adviceSection();

    fireEvent.click(await within(section).findByRole('button', { name: 'Copy install command' }));

    expect(
      await within(section).findByText('Copy did not work. Select the text and copy it yourself.'),
    ).toBeTruthy();
    expect(within(section).queryByText('Copied.')).toBeNull();
  });
});
