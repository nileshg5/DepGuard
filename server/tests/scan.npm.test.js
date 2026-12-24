import { describe, expect, it, vi } from 'vitest';
import { scanConfig } from '../src/config/scan.config.js';
import {
  checkNpmPackage,
  evaluateSignals,
  fetchPackument,
  fetchWeeklyDownloads,
  registryPath,
} from '../src/services/scan/npm.client.js';

const NOW = Date.parse('2026-12-24T00:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const REGISTRY = 'https://registry.npmjs.org/';
const DOWNLOADS = 'https://api.npmjs.org/downloads/point/last-week/';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

// Fresh Response per call, routed by URL. A route may be a function of the URL.
function npmFetch(routes) {
  return vi.fn(async (url) => {
    const route = routes[url];
    if (!route) throw new Error(`unmocked request: ${url}`);
    return typeof route === 'function' ? route() : route;
  });
}

const config = {
  ...scanConfig,
  http: { ...scanConfig.http, retries: 0, backoffMs: 1, timeoutMs: 1000 },
};

const isoDaysAgo = (days) => new Date(NOW - days * DAY).toISOString();

function packumentFor(version, { time, deprecated } = {}) {
  return {
    name: 'pkg',
    time: time ?? { [version]: isoDaysAgo(400) },
    versions: { [version]: deprecated ? { deprecated } : {} },
  };
}

describe('registryPath and fetchPackument', () => {
  it('encodes the slash of a scoped name for the registry', () => {
    expect(registryPath('@scope/tool')).toBe('@scope%2ftool');
    expect(registryPath('ms')).toBe('ms');
  });

  it('requests the packument of a scoped package with the encoded name', async () => {
    const fetchImpl = npmFetch({
      [`${REGISTRY}@scope%2ftool`]: () => json(packumentFor('1.0.0')),
    });
    await fetchPackument('@scope/tool', { config, fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe(`${REGISTRY}@scope%2ftool`);
  });

  it('rejects a packument without a versions map', async () => {
    const fetchImpl = npmFetch({ [`${REGISTRY}pkg`]: () => json({ name: 'pkg' }) });
    await expect(fetchPackument('pkg', { config, fetchImpl })).rejects.toMatchObject({
      kind: 'malformed',
    });
  });
});

describe('fetchWeeklyDownloads', () => {
  it('leaves the slash of a scoped name unencoded for the downloads endpoint', async () => {
    const fetchImpl = npmFetch({
      [`${DOWNLOADS}@scope/tool`]: () => json({ downloads: 5000, package: '@scope/tool' }),
    });
    expect(await fetchWeeklyDownloads('@scope/tool', { config, fetchImpl })).toBe(5000);
  });

  it('rejects a downloads value that is not a number', async () => {
    const fetchImpl = npmFetch({ [`${DOWNLOADS}pkg`]: () => json({ downloads: '12' }) });
    await expect(fetchWeeklyDownloads('pkg', { config, fetchImpl })).rejects.toMatchObject({
      kind: 'malformed',
    });
  });
});

describe('evaluateSignals', () => {
  it('flags a version published inside the recent window', () => {
    const packument = packumentFor('2.0.0', { time: { '2.0.0': isoDaysAgo(3) } });
    const signals = evaluateSignals({ packument, downloads: 50000, version: '2.0.0', now: NOW });
    expect(signals.map((s) => s.kind)).toEqual(['new-release']);
  });

  it('does not flag an old version', () => {
    const packument = packumentFor('1.0.0');
    expect(evaluateSignals({ packument, downloads: 50000, version: '1.0.0', now: NOW })).toEqual(
      [],
    );
  });

  it('flags low weekly downloads below the threshold, and not at it', () => {
    const packument = packumentFor('1.0.0');
    const low = evaluateSignals({ packument, downloads: 999, version: '1.0.0', now: NOW });
    const atLimit = evaluateSignals({ packument, downloads: 1000, version: '1.0.0', now: NOW });
    expect(low.map((s) => s.kind)).toEqual(['low-downloads']);
    expect(atLimit).toEqual([]);
  });

  it('flags a deprecated installed version with its message', () => {
    const packument = packumentFor('1.0.0', { deprecated: 'use other-pkg' });
    const signals = evaluateSignals({ packument, downloads: 50000, version: '1.0.0', now: NOW });
    expect(signals).toEqual([{ kind: 'deprecated', detail: 'use other-pkg' }]);
  });

  it('gives no signal when the time or version entry is missing', () => {
    const packument = { time: {}, versions: {} };
    expect(evaluateSignals({ packument, downloads: null, version: '9.9.9', now: NOW })).toEqual([]);
  });
});

describe('checkNpmPackage', () => {
  it('returns ok checks and signals for a healthy package', async () => {
    const fetchImpl = npmFetch({
      [`${REGISTRY}ms`]: () => json(packumentFor('2.1.3')),
      [`${DOWNLOADS}ms`]: () => json({ downloads: 90000000 }),
    });
    const result = await checkNpmPackage(
      { name: 'ms', version: '2.1.3' },
      { config, fetchImpl, now: NOW },
    );
    expect(result).toEqual({
      signals: [],
      registry: { status: 'ok', reason: null },
      downloads: { status: 'ok', reason: null },
    });
  });

  it('reports an unknown package as a signal, not a failure', async () => {
    const fetchImpl = npmFetch({
      [`${REGISTRY}@acme%2fprivate`]: () => json({ error: 'Not found' }, 404),
      [`${DOWNLOADS}@acme/private`]: () => json({ error: 'nope' }, 404),
    });
    const result = await checkNpmPackage(
      { name: '@acme/private', version: '1.0.0' },
      { config, fetchImpl, now: NOW },
    );
    expect(result.signals.map((s) => s.kind)).toEqual(['unknown-package']);
    expect(result.registry.status).toBe('not-found');
    expect(result.downloads.status).toBe('not-found');
  });

  it('keeps registry signals when only the downloads endpoint fails', async () => {
    const fetchImpl = npmFetch({
      [`${REGISTRY}pkg`]: () => json(packumentFor('1.0.0', { deprecated: 'old' })),
      [`${DOWNLOADS}pkg`]: () => json({ error: 'boom' }, 500),
    });
    const result = await checkNpmPackage(
      { name: 'pkg', version: '1.0.0' },
      { config, fetchImpl, now: NOW },
    );
    expect(result.signals.map((s) => s.kind)).toEqual(['deprecated']);
    expect(result.registry.status).toBe('ok');
    expect(result.downloads).toEqual({ status: 'failed', reason: 'http' });
  });

  it('reports a registry timeout as a failed registry check and no signals', async () => {
    const fetchImpl = vi.fn((url, { signal }) =>
      url.startsWith(REGISTRY)
        ? new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason));
          })
        : json({ downloads: 5 }),
    );
    const fast = { ...config, http: { ...config.http, timeoutMs: 20 } };
    const result = await checkNpmPackage(
      { name: 'pkg', version: '1.0.0' },
      { config: fast, fetchImpl, now: NOW },
    );
    expect(result.registry).toEqual({ status: 'failed', reason: 'timeout' });
    expect(result.signals.map((s) => s.kind)).toEqual(['low-downloads']);
  });

  it('reports a malformed packument as a failed registry check', async () => {
    const fetchImpl = npmFetch({
      [`${REGISTRY}pkg`]: () => json({ name: 'pkg' }),
      [`${DOWNLOADS}pkg`]: () => json({ downloads: 5000 }),
    });
    const result = await checkNpmPackage(
      { name: 'pkg', version: '1.0.0' },
      { config, fetchImpl, now: NOW },
    );
    expect(result.registry).toEqual({ status: 'failed', reason: 'malformed' });
    expect(result.signals).toEqual([]);
  });

  it('never throws, even when every request fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const result = await checkNpmPackage(
      { name: 'pkg', version: '1.0.0' },
      { config, fetchImpl, now: NOW },
    );
    expect(result.registry).toEqual({ status: 'failed', reason: 'network' });
    expect(result.downloads).toEqual({ status: 'failed', reason: 'network' });
  });
});
