import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ScanPage from './ScanPage.jsx';
import { mockApi, renderPage, signedInRoutes } from '../test/helpers.jsx';

const PATH = '/projects/p1/scans/s1';
const SCAN_PATH = 'GET /api/projects/p1/scans/s1';
const FINDINGS_PATH = 'GET /api/projects/p1/scans/s1/findings';

const OK_COVERAGE = [
  { check: 'osv', status: 'ok', notChecked: [] },
  { check: 'npm-registry', status: 'ok', notChecked: [] },
  { check: 'npm-downloads', status: 'ok', notChecked: [] },
];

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
    vulnerablePackages: 1,
    findings: 1,
    vulnerabilities: 1,
    signals: 0,
    bySeverity: { critical: 1, high: 0, medium: 0, low: 0, unknown: 0 },
  },
  coverage: OK_COVERAGE,
  error: null,
  startedAt: '2026-12-24T09:00:00.000Z',
  finishedAt: '2026-12-24T09:00:04.000Z',
  createdAt: '2026-12-24T09:00:00.000Z',
};

const FINDING = {
  id: 'f1',
  scanId: 's1',
  kind: 'vulnerability',
  signalKind: null,
  fingerprint: 'abc',
  packageName: 'lodash',
  ecosystem: 'npm',
  versions: ['4.17.15'],
  direct: true,
  dev: false,
  osvId: 'GHSA-35jh-r3h4-6jhm',
  aliases: ['CVE-2021-23337'],
  summary: 'Command injection in lodash',
  detail: null,
  severity: 'critical',
  severitySource: 'cvss3',
  malicious: false,
  fixedVersions: ['4.17.21'],
  references: [
    { type: 'ADVISORY', url: 'https://github.com/advisories/GHSA-35jh-r3h4-6jhm' },
    { type: 'WEB', url: 'javascript:alert(1)' },
  ],
  score: 40,
  approximate: false,
  status: 'open',
  reopened: false,
  escalated: null,
  triage: null,
};

const findingsOf = (items) => [200, { items, page: 1, limit: 20, total: items.length }];

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('scan page: trust', () => {
  it('shows a completed scan with its score and no warning', async () => {
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [200, { scan: SCAN }],
      [FINDINGS_PATH]: findingsOf([FINDING]),
      'GET /api/projects/p1/scans/s1/fix-advice': [
        200,
        { scanId: 's1', disclaimer: 'Based on known advisories only.', items: [] },
      ],
    });
    renderPage(<ScanPage />, { path: PATH });

    expect(await screen.findByRole('heading', { name: 'Scan result' })).toBeTruthy();
    expect(screen.getByText('of 100').closest('p').textContent).toContain('40');
    expect(screen.queryByRole('alert', { name: /incomplete/i })).toBeNull();
    expect(screen.queryByText('This scan is incomplete.')).toBeNull();
    expect(screen.queryByText(/all clear/i)).toBeNull();
  });

  it('warns on a partial scan and lists what was not checked', async () => {
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [
        200,
        {
          scan: {
            ...SCAN,
            status: 'partial',
            coverage: [
              {
                check: 'osv',
                status: 'partial',
                notChecked: [{ name: 'minimist', version: '1.2.0', reason: 'osv:timeout' }],
              },
              { check: 'npm-registry', status: 'ok', notChecked: [] },
            ],
          },
        },
      ],
      [FINDINGS_PATH]: findingsOf([FINDING]),
    });
    renderPage(<ScanPage />, { path: PATH });

    const warning = await screen.findByText('This scan is incomplete.');
    const alert = warning.closest('[role="alert"]');
    expect(alert.textContent).toContain('minimist@1.2.0');
    expect(alert.textContent).toContain('The vulnerability database did not answer');
    expect(screen.queryByText(/all clear/i)).toBeNull();
  });

  it('never presents a failed scan as clean, and shows no findings', async () => {
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [
        200,
        {
          scan: {
            ...SCAN,
            status: 'failed',
            riskScore: null,
            error: 'Scan did not finish',
            coverage: [{ check: 'osv', status: 'failed', notChecked: [] }],
          },
        },
      ],
    });
    renderPage(<ScanPage />, { path: PATH });

    const alert = (await screen.findByText('This scan could not check the packages.')).closest(
      '[role="alert"]',
    );
    expect(alert.textContent).toContain('No result from this scan says a package is safe.');
    expect(alert.textContent).toContain('Scan did not finish');
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('scan page: findings', () => {
  it('shows findings with severity text and a malicious badge where it applies', async () => {
    const malicious = {
      ...FINDING,
      id: 'f2',
      packageName: 'evil-pkg',
      malicious: true,
      severitySource: 'malicious',
      fixedVersions: [],
      references: [],
    };
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [200, { scan: SCAN }],
      [FINDINGS_PATH]: findingsOf([FINDING, malicious]),
    });
    renderPage(<ScanPage />, { path: PATH });

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Critical')).toBeTruthy();
    expect(within(table).getByText('Malicious package')).toBeTruthy();
  });

  it('asks the server for the severity filter when a severity is picked', async () => {
    const { calls } = mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [200, { scan: SCAN }],
      [FINDINGS_PATH]: findingsOf([FINDING]),
    });
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');

    fireEvent.click(screen.getByRole('radio', { name: 'Critical' }));

    const last = calls.filter((call) => call.key === FINDINGS_PATH).at(-1);
    expect(last.search).toContain('severity=critical');
  });

  it('shows the details of a chosen finding with only safe advisory links', async () => {
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [200, { scan: SCAN }],
      [FINDINGS_PATH]: findingsOf([FINDING]),
    });
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');

    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    const details = await screen.findByRole('article');
    const link = within(details).getByRole('link', { name: /ADVISORY/ });
    expect(link.getAttribute('href')).toBe('https://github.com/advisories/GHSA-35jh-r3h4-6jhm');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(within(details).queryByRole('link', { name: /WEB/ })).toBeNull();
    expect(within(details).getByText(/javascript:alert/)).toBeTruthy();
    expect(
      within(details).getByText(/Suggested versions are based on known advisories only/),
    ).toBeTruthy();
  });

  it('tells the user to remove a malicious package, with no safe version offered', async () => {
    const malicious = {
      ...FINDING,
      malicious: true,
      severitySource: 'malicious',
      fixedVersions: [],
      references: [],
    };
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [200, { scan: SCAN }],
      [FINDINGS_PATH]: findingsOf([malicious]),
    });
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');

    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    expect(await screen.findByText('Remove this package.')).toBeTruthy();
    expect(screen.queryByText(/Suggested versions are based/)).toBeNull();
  });

  it('shows a not-found message when the scan does not exist', async () => {
    mockApi({
      ...signedInRoutes,
      [SCAN_PATH]: [404, { error: { code: 'NOT_FOUND', message: 'Scan not found' } }],
    });
    renderPage(<ScanPage />, { path: PATH });
    expect(await screen.findByText('That was not found. It may have been deleted.')).toBeTruthy();
  });
});
