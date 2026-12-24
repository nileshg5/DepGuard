import { describe, expect, it, vi } from 'vitest';
import { scanConfig } from '../src/config/scan.config.js';
import {
  fetchVulnerabilities,
  getVulnerability,
  normalizeVulnerability,
  queryBatch,
} from '../src/services/scan/osv.client.js';

const BATCH = 'https://api.osv.dev/v1/querybatch';
const QUERY = 'https://api.osv.dev/v1/query';
const VULN = 'https://api.osv.dev/v1/vulns/';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// Routes a request by URL and method. Each route returns a Response or throws.
function osvFetch(routes) {
  return vi.fn(async (url, init = {}) => {
    const key = `${init.method ?? 'GET'} ${url}`;
    const route = routes[key] ?? routes[url];
    if (!route) throw new Error(`unmocked request: ${key}`);
    return typeof route === 'function' ? route(init) : route;
  });
}

const config = {
  ...scanConfig,
  osv: { ...scanConfig.osv, batchSize: 100, maxPageRounds: 5, detailConcurrency: 5 },
  http: { ...scanConfig.http, retries: 0, backoffMs: 1, timeoutMs: 1000 },
};

const lodash = { name: 'lodash', version: '4.17.15' };
const clean = { name: 'ms', version: '2.1.3' };

describe('queryBatch', () => {
  it('returns advisory ids per package and an empty list for a clean package', async () => {
    const fetchImpl = osvFetch({
      [`POST ${BATCH}`]: json({
        results: [{ vulns: [{ id: 'GHSA-aaaa', modified: 'x' }] }, {}],
      }),
    });
    const { idsByKey, failedByKey } = await queryBatch([lodash, clean], { fetchImpl, config });
    expect(idsByKey.get('lodash@4.17.15')).toEqual(['GHSA-aaaa']);
    expect(idsByKey.get('ms@2.1.3')).toEqual([]);
    expect(failedByKey.size).toBe(0);
  });

  it('sends npm package queries with exact versions', async () => {
    const fetchImpl = osvFetch({ [`POST ${BATCH}`]: json({ results: [{}, {}] }) });
    await queryBatch([lodash, clean], { fetchImpl, config });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.queries[0]).toEqual({
      package: { name: 'lodash', ecosystem: 'npm' },
      version: '4.17.15',
    });
  });

  it('splits requests into chunks of batchSize', async () => {
    const fetchImpl = osvFetch({
      [`POST ${BATCH}`]: (init) => {
        const count = JSON.parse(init.body).queries.length;
        return json({ results: Array.from({ length: count }, () => ({})) });
      },
    });
    const pairs = [lodash, clean, { name: 'a', version: '1.0.0' }];
    const small = { ...config, osv: { ...config.osv, batchSize: 2 } };
    const { idsByKey } = await queryBatch(pairs, { fetchImpl, config: small });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(idsByKey.size).toBe(3);
  });

  it('follows next_page_token through the single-query endpoint and merges the pages', async () => {
    const fetchImpl = osvFetch({
      [`POST ${BATCH}`]: json({
        results: [{ vulns: [{ id: 'GHSA-1' }], next_page_token: 'T1' }],
      }),
      [`POST ${QUERY}`]: (init) => {
        const body = JSON.parse(init.body);
        if (body.page_token === 'T1') return json({ vulns: [{ id: 'GHSA-2' }] });
        throw new Error('unexpected page token');
      },
    });
    const { idsByKey, failedByKey } = await queryBatch([lodash], { fetchImpl, config });
    expect(idsByKey.get('lodash@4.17.15')).toEqual(['GHSA-1', 'GHSA-2']);
    expect(failedByKey.size).toBe(0);
  });

  it('marks a package as not checked when pagination never ends', async () => {
    const fetchImpl = osvFetch({
      [`POST ${BATCH}`]: () => json({ results: [{ vulns: [], next_page_token: 'T' }] }),
      [`POST ${QUERY}`]: () => json({ vulns: [], next_page_token: 'T' }),
    });
    const tight = { ...config, osv: { ...config.osv, maxPageRounds: 2 } };
    const { idsByKey, failedByKey } = await queryBatch([lodash], { fetchImpl, config: tight });
    expect(idsByKey.has('lodash@4.17.15')).toBe(false);
    expect(failedByKey.get('lodash@4.17.15')).toBe('malformed');
  });

  it('marks every pair in a chunk as not checked when the result count does not match', async () => {
    const fetchImpl = osvFetch({ [`POST ${BATCH}`]: json({ results: [{}] }) });
    const { idsByKey, failedByKey } = await queryBatch([lodash, clean], { fetchImpl, config });
    expect(idsByKey.size).toBe(0);
    expect(failedByKey.get('lodash@4.17.15')).toBe('malformed');
    expect(failedByKey.get('ms@2.1.3')).toBe('malformed');
  });

  it('marks a pair as not checked when a vulnerability id is not a string', async () => {
    const fetchImpl = osvFetch({ [`POST ${BATCH}`]: json({ results: [{ vulns: [{ id: 42 }] }] }) });
    const { failedByKey } = await queryBatch([lodash], { fetchImpl, config });
    expect(failedByKey.get('lodash@4.17.15')).toBe('malformed');
  });

  it('marks only the pairs of a failed chunk as not checked', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json({ results: [{ vulns: [{ id: 'GHSA-1' }] }] }))
      .mockResolvedValueOnce(json({ error: 'down' }, 503));
    const small = { ...config, osv: { ...config.osv, batchSize: 1 } };
    const { idsByKey, failedByKey } = await queryBatch([lodash, clean], {
      fetchImpl,
      config: small,
    });
    expect(idsByKey.get('lodash@4.17.15')).toEqual(['GHSA-1']);
    expect(failedByKey.get('ms@2.1.3')).toBe('http');
  });

  it('marks pairs as not checked when the batch request times out', async () => {
    const fetchImpl = vi.fn(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    );
    const fast = { ...config, http: { ...config.http, timeoutMs: 20 } };
    const { failedByKey } = await queryBatch([lodash], { fetchImpl, config: fast });
    expect(failedByKey.get('lodash@4.17.15')).toBe('timeout');
  });
});

describe('getVulnerability and fetchVulnerabilities', () => {
  it('fetches a record by id with the id encoded in the path', async () => {
    const record = { id: 'GHSA-abcd-1234-wxyz' };
    const fetchImpl = osvFetch({ [`GET ${VULN}GHSA-abcd-1234-wxyz`]: json(record) });
    expect(await getVulnerability('GHSA-abcd-1234-wxyz', { fetchImpl, config })).toEqual(record);
  });

  it('rejects an id with unexpected characters without sending a request', async () => {
    const fetchImpl = osvFetch({});
    await expect(getVulnerability('../etc', { fetchImpl, config })).rejects.toMatchObject({
      kind: 'malformed',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a record without an id', async () => {
    const fetchImpl = osvFetch({ [`GET ${VULN}GHSA-x`]: json({ summary: 'no id' }) });
    await expect(getVulnerability('GHSA-x', { fetchImpl, config })).rejects.toMatchObject({
      kind: 'malformed',
    });
  });

  it('reports a failed detail fetch per id without failing the others', async () => {
    const fetchImpl = osvFetch({
      [`GET ${VULN}GHSA-good`]: json({ id: 'GHSA-good' }),
      [`GET ${VULN}GHSA-missing`]: json({ message: 'not found' }, 404),
    });
    const byId = await fetchVulnerabilities(['GHSA-good', 'GHSA-missing'], { fetchImpl, config });
    expect(byId.get('GHSA-good')).toEqual({ record: { id: 'GHSA-good' } });
    expect(byId.get('GHSA-missing')).toEqual({ error: 'http' });
  });
});

describe('normalizeVulnerability', () => {
  const lodashRecord = {
    id: 'GHSA-35jh-r3h4-6jhm',
    aliases: ['GHSA-zzzz', 'CVE-2021-23337'],
    summary: 'Command injection in lodash',
    modified: '2024-01-01T00:00:00Z',
    severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
    affected: [
      {
        package: { ecosystem: 'npm', name: 'lodash' },
        ranges: [
          {
            type: 'SEMVER',
            events: [{ introduced: '0' }, { fixed: '4.17.21' }],
          },
        ],
        database_specific: { severity: 'HIGH' },
      },
      {
        package: { ecosystem: 'npm', name: 'other' },
        ranges: [{ type: 'SEMVER', events: [{ fixed: '9.9.9' }] }],
      },
    ],
    references: [{ type: 'ADVISORY', url: 'https://example.test/adv' }],
  };

  it('returns the advisory with CVE aliases first and the package fixed versions', () => {
    const result = normalizeVulnerability(lodashRecord, { name: 'lodash' });
    expect(result).toEqual({
      osvId: 'GHSA-35jh-r3h4-6jhm',
      aliases: ['CVE-2021-23337', 'GHSA-zzzz'],
      summary: 'Command injection in lodash',
      severity: 'critical',
      severitySource: 'cvss3',
      malicious: false,
      fixedVersions: ['4.17.21'],
      affectedRanges: [{ introduced: '0.0.0', end: '4.17.21', endInclusive: false }],
      references: [{ type: 'ADVISORY', url: 'https://example.test/adv' }],
      modified: '2024-01-01T00:00:00Z',
    });
  });

  it('returns null for a withdrawn advisory', () => {
    const withdrawn = { ...lodashRecord, withdrawn: '2025-01-01T00:00:00Z' };
    expect(normalizeVulnerability(withdrawn, { name: 'lodash' })).toBeNull();
  });

  it('uses the database label when there is no CVSS v3 entry', () => {
    const record = { ...lodashRecord, severity: [] };
    const result = normalizeVulnerability(record, { name: 'lodash' });
    expect(result.severity).toBe('high');
    expect(result.severitySource).toBe('database');
  });

  it('is unknown when no severity is given', () => {
    const record = { id: 'GHSA-none', affected: [] };
    expect(normalizeVulnerability(record, { name: 'x' })).toMatchObject({
      severity: 'unknown',
      severitySource: 'unknown',
      fixedVersions: [],
      aliases: [],
      summary: null,
    });
  });

  it('matches scoped package names exactly', () => {
    const record = {
      id: 'GHSA-scope',
      affected: [
        {
          package: { ecosystem: 'npm', name: '@scope/tool' },
          ranges: [{ type: 'SEMVER', events: [{ fixed: '2.0.0' }] }],
        },
      ],
    };
    expect(normalizeVulnerability(record, { name: '@scope/tool' }).fixedVersions).toEqual([
      '2.0.0',
    ]);
    expect(normalizeVulnerability(record, { name: 'scope' }).fixedVersions).toEqual([]);
  });

  it('ignores fixed events that are not valid versions and drops malformed references', () => {
    const record = {
      id: 'GHSA-bad',
      affected: [
        {
          package: { ecosystem: 'npm', name: 'x' },
          ranges: [{ type: 'SEMVER', events: [{ fixed: 'soon' }, { fixed: '1.2.3' }] }],
        },
      ],
      references: [{ type: 'WEB' }, { type: 'WEB', url: 'https://ok.test' }],
    };
    const result = normalizeVulnerability(record, { name: 'x' });
    expect(result.fixedVersions).toEqual(['1.2.3']);
    expect(result.references).toEqual([{ type: 'WEB', url: 'https://ok.test' }]);
  });
});
