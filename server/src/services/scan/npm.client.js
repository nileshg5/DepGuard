import { scanConfig } from '../../config/scan.config.js';
import { ExternalError, fetchJson } from './http.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function httpOptions(config, fetchImpl) {
  return {
    fetchImpl,
    timeoutMs: config.http.timeoutMs,
    retries: config.http.retries,
    backoffMs: config.http.backoffMs,
    maxBodyBytes: config.http.maxBodyBytes,
  };
}

// The packument route takes a scoped name with the slash encoded (@scope%2fname).
export function registryPath(name) {
  return name.replace('/', '%2f');
}

export async function fetchPackument(name, options = {}) {
  const config = options.config ?? scanConfig;
  const url = `${config.npm.registryUrl}/${registryPath(name)}`;
  const { json } = await fetchJson(url, httpOptions(config, options.fetchImpl));
  if (!json || typeof json !== 'object' || typeof json.versions !== 'object') {
    throw new ExternalError('malformed', 'Packument has no versions map', { url });
  }
  return json;
}

// The downloads endpoint takes a scoped name with the slash left as is.
export async function fetchWeeklyDownloads(name, options = {}) {
  const config = options.config ?? scanConfig;
  const url = `${config.npm.downloadsUrl}/${name}`;
  const { json } = await fetchJson(url, httpOptions(config, options.fetchImpl));
  if (typeof json?.downloads !== 'number' || !Number.isFinite(json.downloads)) {
    throw new ExternalError('malformed', 'Downloads count is not a number', { url });
  }
  return json.downloads;
}

// Signals for one installed version. Missing time or deprecation data gives no signal, not a failure.
// A null packument (registry failed) still allows the downloads signal.
export function evaluateSignals({ packument, downloads, version, now, config = scanConfig }) {
  const signals = [];
  const npm = config.npm;

  const published = packument?.time?.[version];
  const publishedAt = typeof published === 'string' ? Date.parse(published) : NaN;
  if (Number.isFinite(publishedAt)) {
    const ageDays = (now - publishedAt) / DAY_MS;
    if (ageDays >= 0 && ageDays <= npm.recentReleaseDays) {
      signals.push({ kind: 'new-release', detail: `version published ${published}` });
    }
  }

  const info = packument?.versions?.[version];
  if (info && typeof info.deprecated === 'string' && info.deprecated.length > 0) {
    signals.push({ kind: 'deprecated', detail: info.deprecated });
  }

  if (typeof downloads === 'number' && downloads < npm.lowWeeklyDownloads) {
    signals.push({ kind: 'low-downloads', detail: `${downloads} downloads last week` });
  }

  return signals;
}

function statusFrom(err) {
  if (err instanceof ExternalError && err.kind === 'http' && err.status === 404) {
    return { status: 'not-found', reason: null };
  }
  return { status: 'failed', reason: err instanceof ExternalError ? err.kind : 'network' };
}

// Checks one direct dependency. Never throws.
// Result: { signals, registry: { status, reason }, downloads: { status, reason } }, where
// status is 'ok' | 'not-found' | 'failed'.
export async function checkNpmPackage({ name, version }, options = {}) {
  const config = options.config ?? scanConfig;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? Date.now();

  let packument = null;
  let registry = { status: 'ok', reason: null };
  try {
    packument = await fetchPackument(name, { config, fetchImpl });
  } catch (err) {
    registry = statusFrom(err);
  }

  let downloads = null;
  let downloadsStatus = { status: 'ok', reason: null };
  try {
    downloads = await fetchWeeklyDownloads(name, { config, fetchImpl });
  } catch (err) {
    downloadsStatus = statusFrom(err);
  }

  const signals = [];
  if (registry.status === 'not-found') {
    signals.push({ kind: 'unknown-package', detail: 'not found on the npm registry' });
  }
  signals.push(...evaluateSignals({ packument, downloads, version, now, config }));
  return { signals, registry, downloads: downloadsStatus };
}
