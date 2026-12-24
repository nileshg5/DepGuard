import { vi } from 'vitest';
import { scanConfig } from '../src/config/scan.config.js';

export const OSV_BATCH = 'https://api.osv.dev/v1/querybatch';
export const OSV_VULNS = 'https://api.osv.dev/v1/vulns/';
export const NPM_REGISTRY = 'https://registry.npmjs.org/';
export const NPM_DOWNLOADS = 'https://api.npmjs.org/downloads/point/last-week/';

// Test config: no retries, short waits, short timeouts.
export const testScanConfig = {
  ...scanConfig,
  http: { ...scanConfig.http, retries: 0, backoffMs: 1, timeoutMs: 2000 },
};

export const DAY_MS = 24 * 60 * 60 * 1000;
export const NOW = Date.parse('2026-12-24T00:00:00Z');

export function packumentFor(version, { time, deprecated } = {}) {
  return {
    name: 'pkg',
    time: time ?? { [version]: new Date(NOW - 400 * DAY_MS).toISOString() },
    versions: { [version]: deprecated ? { deprecated } : {} },
  };
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// Every external request is answered from this spec. Anything else is recorded in `unmocked`.
// Options:
//   osvVulns:      { 'name@version': [advisoryId, ...] }
//   osvRecords:    { advisoryId: record }
//   osvBatchStatus: HTTP status to return for every batch request (failure simulation)
//   osvBatchBody:  raw body to return for every batch request (malformed simulation)
//   packuments:    { name: packument }   (missing name -> 404)
//   downloads:     { name: count | null } (default 100000; null -> 404)
//   registryDown:  true -> registry requests fail with a network error
//   downloadsDown: true -> downloads requests fail with a network error
export function fakeExternal(spec = {}) {
  const unmocked = [];
  const fetchImpl = vi.fn(async (url, init = {}) => {
    if (url === OSV_BATCH && init.method === 'POST') {
      if (spec.osvBatchStatus) return json({ error: 'down' }, spec.osvBatchStatus);
      if (spec.osvBatchBody !== undefined) return json(spec.osvBatchBody);
      const { queries } = JSON.parse(init.body);
      return json({
        results: queries.map((q) => ({
          vulns: (spec.osvVulns?.[`${q.package.name}@${q.version}`] ?? []).map((id) => ({ id })),
        })),
      });
    }
    if (url.startsWith(OSV_VULNS)) {
      const id = decodeURIComponent(url.slice(OSV_VULNS.length));
      const record = spec.osvRecords?.[id];
      return record ? json(record) : json({ message: 'not found' }, 404);
    }
    if (url.startsWith(NPM_REGISTRY)) {
      if (spec.registryDown) throw new TypeError('fetch failed');
      const name = decodeURIComponent(url.slice(NPM_REGISTRY.length));
      const packument = spec.packuments?.[name];
      return packument ? json(packument) : json({ error: 'Not found' }, 404);
    }
    if (url.startsWith(NPM_DOWNLOADS)) {
      if (spec.downloadsDown) throw new TypeError('fetch failed');
      const name = url.slice(NPM_DOWNLOADS.length);
      // A null entry means the downloads endpoint has no data for this package (404).
      if (name in (spec.downloads ?? {}) && spec.downloads[name] === null) {
        return json({ error: 'nope' }, 404);
      }
      const downloads = spec.downloads?.[name] ?? 100000;
      return json({ downloads, package: name });
    }
    unmocked.push(url);
    return json({ error: 'unmocked' }, 599);
  });
  return { fetchImpl, unmocked };
}

// Advisory record with a CVSS v3 critical vector, a CVE alias, and a fixed version.
export function advisoryFor(id, { name = 'lodash', fixed = '4.17.21', withdrawn } = {}) {
  return {
    id,
    aliases: [`CVE-2099-${id.slice(-4)}`],
    summary: `Advisory ${id}`,
    modified: '2026-01-01T00:00:00Z',
    ...(withdrawn ? { withdrawn } : {}),
    severity: [{ type: 'CVSS_V3', score: 'CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H' }],
    affected: [
      {
        package: { ecosystem: 'npm', name },
        ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed }] }],
      },
    ],
    references: [{ type: 'ADVISORY', url: `https://example.test/${id}` }],
  };
}
