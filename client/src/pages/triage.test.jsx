import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ScanPage from './ScanPage.jsx';
import { mockApi, renderPage, signedInRoutes } from '../test/helpers.jsx';

const PATH = '/projects/p1/scans/s1';
const SCAN_PATH = 'GET /api/projects/p1/scans/s1';
const FINDINGS_PATH = 'GET /api/projects/p1/scans/s1/findings';
const PATCH_PATH = 'PATCH /api/projects/p1/scans/s1/findings/f1';
const BULK_PATH = 'POST /api/projects/p1/findings/triage';

const SCAN = {
  id: 's1',
  projectId: 'p1',
  uploadId: 'u1',
  status: 'completed',
  riskScore: 80,
  approximate: false,
  counts: {
    packages: 9,
    direct: 4,
    vulnerablePackages: 2,
    findings: 2,
    vulnerabilities: 2,
    signals: 0,
    bySeverity: { critical: 1, high: 1, medium: 0, low: 0, unknown: 0 },
  },
  coverage: [{ check: 'osv', status: 'ok', notChecked: [] }],
  error: null,
  startedAt: '2026-12-24T09:00:00.000Z',
  finishedAt: '2026-12-24T09:00:04.000Z',
  createdAt: '2026-12-24T09:00:00.000Z',
};

function finding(id, packageName, severity) {
  return {
    id,
    scanId: 's1',
    kind: 'vulnerability',
    signalKind: null,
    fingerprint: `fp-${id}`,
    packageName,
    ecosystem: 'npm',
    versions: ['1.0.0'],
    direct: true,
    dev: false,
    osvId: `GHSA-${id}`,
    aliases: [],
    summary: 'Something',
    detail: null,
    severity,
    severitySource: 'cvss3',
    malicious: false,
    fixedVersions: [],
    references: [],
    score: 40,
    approximate: false,
    status: 'open',
    reopened: false,
    escalated: null,
    triage: null,
  };
}

const FINDINGS = [finding('f1', 'lodash', 'critical'), finding('f2', 'minimist', 'high')];

const findingsOf = (items) => [200, { items, page: 1, limit: 20, total: items.length }];

function baseRoutes(extra = {}) {
  return {
    ...signedInRoutes,
    [SCAN_PATH]: [200, { scan: SCAN }],
    [FINDINGS_PATH]: findingsOf(FINDINGS),
    'GET /api/projects/p1/scans/s1/fix-advice': [
      200,
      { scanId: 's1', disclaimer: 'Based on known advisories only.', items: [] },
    ],
    ...extra,
  };
}

function bodyOf(calls, key) {
  const call = calls.find((c) => c.key === key);
  return call ? JSON.parse(call.init.body) : undefined;
}

const triageGroup = () => screen.getByRole('radiogroup', { name: 'Triage status' });

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('single triage', () => {
  it('refuses to ignore a finding without a reason, and sends nothing', async () => {
    const { calls } = mockApi(
      baseRoutes({ [PATCH_PATH]: [200, { finding: { ...FINDINGS[0], status: 'ignored' } }] }),
    );
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    fireEvent.click(within(triageGroup()).getByRole('radio', { name: 'Ignored' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Give a reason of 3 to 200 characters');
    expect(calls.some((c) => c.init.method === 'PATCH')).toBe(false);
  });

  it('ignores with a trimmed reason and reports it saved', async () => {
    const { calls } = mockApi(
      baseRoutes({
        [PATCH_PATH]: [
          200,
          {
            finding: {
              ...FINDINGS[0],
              status: 'ignored',
              triage: { status: 'ignored', reason: 'Only used in tests', note: null },
            },
          },
        ],
      }),
    );
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    fireEvent.click(within(triageGroup()).getByRole('radio', { name: 'Ignored' }));
    fireEvent.change(screen.getByLabelText('Reason for ignoring (required)'), {
      target: { value: '  Only used in tests  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(bodyOf(calls, PATCH_PATH)).toEqual({ status: 'ignored', reason: 'Only used in tests' });
  });

  it('sends no reason when the finding is marked fixed', async () => {
    const { calls } = mockApi(
      baseRoutes({ [PATCH_PATH]: [200, { finding: { ...FINDINGS[0], status: 'fixed' } }] }),
    );
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    fireEvent.click(within(triageGroup()).getByRole('radio', { name: 'Fixed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByText('Saved.');
    expect(bodyOf(calls, PATCH_PATH)).toEqual({ status: 'fixed' });
  });

  it('shows the server message inline when the server refuses the change', async () => {
    mockApi(
      baseRoutes({
        [PATCH_PATH]: [
          400,
          { error: { code: 'VALIDATION_ERROR', message: 'Reason is not allowed here' } },
        ],
      }),
    );
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    fireEvent.click(within(triageGroup()).getByRole('radio', { name: 'Fixed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Reason is not allowed here')).toBeTruthy();
  });

  it('says the finding was not found when it has gone', async () => {
    mockApi(
      baseRoutes({
        [PATCH_PATH]: [404, { error: { code: 'NOT_FOUND', message: 'Finding not found' } }],
      }),
    );
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'Details for lodash' }));

    fireEvent.click(within(triageGroup()).getByRole('radio', { name: 'Fixed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('That was not found. It may have been deleted.')).toBeTruthy();
  });
});

describe('bulk triage', () => {
  it('applies one decision to every selected finding', async () => {
    const { calls } = mockApi(baseRoutes({ [BULK_PATH]: [200, { updated: 2 }] }));
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all findings on this page' }));
    const bulk = await screen.findByRole('form', { name: 'Triage selected findings' });
    fireEvent.click(within(bulk).getByRole('radio', { name: 'Ignored' }));
    fireEvent.change(within(bulk).getByLabelText('Reason for ignoring (required)'), {
      target: { value: 'Dev tooling only' },
    });
    fireEvent.click(within(bulk).getByRole('button', { name: 'Apply to selected' }));

    expect(await screen.findByText('Updated 2 findings.')).toBeTruthy();
    expect(bodyOf(calls, BULK_PATH)).toEqual({
      findingIds: ['f1', 'f2'],
      status: 'ignored',
      reason: 'Dev tooling only',
    });
  });

  it('refuses a bulk ignore without a reason, and sends nothing', async () => {
    const { calls } = mockApi(baseRoutes({ [BULK_PATH]: [200, { updated: 1 }] }));
    renderPage(<ScanPage />, { path: PATH });
    await screen.findByRole('table');

    fireEvent.click(screen.getByRole('checkbox', { name: /Select lodash/ }));
    const bulk = await screen.findByRole('form', { name: 'Triage selected findings' });
    fireEvent.click(within(bulk).getByRole('button', { name: 'Apply to selected' }));

    expect(await within(bulk).findByRole('alert')).toBeTruthy();
    expect(calls.some((c) => c.key === BULK_PATH)).toBe(false);
  });
});
