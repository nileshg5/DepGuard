import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ComparePage from './ComparePage.jsx';
import { mockApi, renderPage, signedInRoutes } from '../test/helpers.jsx';

const PATH = '/projects/p1/compare';
const SCANS_KEY = 'GET /api/projects/p1/scans';
const COMPARE_KEY = 'GET /api/projects/p1/compare';

const scan = (id, status = 'completed', riskScore = 40) => ({
  id,
  projectId: 'p1',
  uploadId: 'u1',
  status,
  riskScore,
  approximate: false,
  counts: {},
  coverage: [],
  createdAt: `2026-12-24T0${id === 's1' ? '9' : '10'}:00:00.000Z`,
});

const SCANS = [scan('s2'), scan('s1', 'completed', 30)];

const EMPTY = { count: 0, truncated: false, items: [] };

function comparison(categoryOverrides = {}, top = {}) {
  return {
    base: { scanId: 's1', status: 'completed', riskScore: 30, createdAt: 'x' },
    head: { scanId: 's2', status: 'completed', riskScore: 40, createdAt: 'x' },
    riskDelta: 10,
    ...top,
    categories: {
      new: { count: 1, truncated: false, items: [{ fingerprint: 'n', packageName: 'qs' }] },
      resolved: EMPTY,
      notChecked: {
        count: 1,
        truncated: false,
        items: [{ fingerprint: 'g', packageName: 'minimist', reason: 'base-not-checked' }],
      },
      severityChanged: EMPTY,
      unchanged: EMPTY,
      ...categoryOverrides,
    },
  };
}

function routes(result = comparison()) {
  return {
    ...signedInRoutes,
    [SCANS_KEY]: [200, { items: SCANS, page: 1, limit: 100, total: SCANS.length }],
    [COMPARE_KEY]: [200, result],
  };
}

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('compare page', () => {
  it('compares the newest scan with the one before it by default', async () => {
    const { calls } = mockApi(routes());
    renderPage(<ComparePage />, { path: PATH });

    await screen.findByText('New in the later scan');
    const compare = calls.find((call) => call.key === COMPARE_KEY);
    expect(compare.search).toBe('?base=s1&head=s2');
  });

  it('lists not-checked findings first, with the reason', async () => {
    mockApi(routes());
    renderPage(<ComparePage />, { path: PATH });

    await screen.findByText('New in the later scan');
    const headings = screen
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(headings[0]).toMatch(/Not checked in one of the scans/);
    expect(headings[1]).toMatch(/New in the later scan/);
    expect(
      screen.getByText(
        /The earlier scan did not check this package, so it cannot say whether this is new./,
      ).textContent,
    ).toContain('minimist');
  });

  it('says when a list is cut short', async () => {
    mockApi(
      routes(
        comparison({
          new: {
            count: 250,
            truncated: true,
            items: Array.from({ length: 200 }, (_, index) => ({
              fingerprint: `f${index}`,
              packageName: `pkg-${index}`,
            })),
          },
        }),
      ),
    );
    renderPage(<ComparePage />, { path: PATH });

    expect(
      await screen.findByText('Only the first 200 are listed. There are 250 in total.'),
    ).toBeTruthy();
  });

  it('warns that results are less certain when a scan is incomplete', async () => {
    mockApi(
      routes(
        comparison(
          {},
          {
            base: { scanId: 's1', status: 'partial', riskScore: 30, createdAt: 'x' },
          },
        ),
      ),
    );
    renderPage(<ComparePage />, { path: PATH });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The earlier scan is partial.');
    expect(alert.textContent).toContain('results below are less certain');
  });

  it('says the risk change is not available when a scan failed', async () => {
    mockApi(routes(comparison({}, { riskDelta: null })));
    renderPage(<ComparePage />, { path: PATH });

    const risk = await screen.findByText(/Risk change:/);
    expect(risk.textContent).toContain('not available (a scan failed or is still running)');
  });

  it('refuses to compare a scan with itself, and sends no comparison', async () => {
    const { calls } = mockApi(routes());
    renderPage(<ComparePage />, { path: `${PATH}?base=s2&head=s2` });

    expect(await screen.findByText('Choose two different scans to compare.')).toBeTruthy();
    expect(calls.some((call) => call.key === COMPARE_KEY)).toBe(false);
  });

  it('asks for two scans when the project has fewer than two', async () => {
    mockApi({
      ...signedInRoutes,
      [SCANS_KEY]: [200, { items: [scan('s2')], page: 1, limit: 100, total: 1 }],
    });
    renderPage(<ComparePage />, { path: PATH });

    expect(await screen.findByText(/Compare needs two scans of this project/)).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
