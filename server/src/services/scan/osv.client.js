import semver from 'semver';
import { scanConfig } from '../../config/scan.config.js';
import { ExternalError, fetchJson, mapWithConcurrency } from './http.js';
import { resolveSeverity } from './severity.js';

const VULN_ID_PATTERN = /^[a-zA-Z0-9:_.-]+$/;

export function pairKey(name, version) {
  return `${name}@${version}`;
}

function queryBody({ name, version }, pageToken) {
  const query = { package: { name, ecosystem: 'npm' }, version };
  return pageToken ? { ...query, page_token: pageToken } : query;
}

function checkVulnList(list, url) {
  const vulns = list?.vulns ?? [];
  if (!Array.isArray(vulns) || vulns.some((vuln) => typeof vuln?.id !== 'string')) {
    throw new ExternalError('malformed', 'Unexpected vulnerability list shape', { url });
  }
  const nextPageToken = list?.next_page_token ?? null;
  if (nextPageToken !== null && typeof nextPageToken !== 'string') {
    throw new ExternalError('malformed', 'Unexpected page token shape', { url });
  }
  return { ids: vulns.map((vuln) => vuln.id), nextPageToken };
}

// Follows one pair's pages through the single-query endpoint, which is the one that accepts page_token.
async function followPages(pair, firstToken, options) {
  const { fetchImpl, config } = options;
  const url = `${config.osv.baseUrl}/query`;
  const ids = [];
  let token = firstToken;
  for (let round = 1; token; round += 1) {
    if (round > config.osv.maxPageRounds) {
      throw new ExternalError('malformed', 'Too many pages for one package', { url });
    }
    const { json } = await fetchJson(url, {
      method: 'POST',
      body: queryBody(pair, token),
      fetchImpl,
      timeoutMs: config.http.timeoutMs,
      retries: config.http.retries,
      backoffMs: config.http.backoffMs,
    });
    const page = checkVulnList(json, url);
    ids.push(...page.ids);
    token = page.nextPageToken;
  }
  return ids;
}

// Batch query: returns { idsByKey: Map<key, string[]>, failedByKey: Map<key, reason> }.
// A pair is only "checked" when every page for it was read.
export async function queryBatch(pairs, options = {}) {
  const config = options.config ?? scanConfig;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const idsByKey = new Map();
  const failedByKey = new Map();
  const url = `${config.osv.baseUrl}/querybatch`;

  for (let start = 0; start < pairs.length; start += config.osv.batchSize) {
    const chunk = pairs.slice(start, start + config.osv.batchSize);
    let batch;
    try {
      const { json } = await fetchJson(url, {
        method: 'POST',
        body: { queries: chunk.map((pair) => queryBody(pair)) },
        fetchImpl,
        timeoutMs: config.http.timeoutMs,
        retries: config.http.retries,
        backoffMs: config.http.backoffMs,
      });
      if (!Array.isArray(json?.results) || json.results.length !== chunk.length) {
        throw new ExternalError('malformed', 'Batch result count does not match the request', {
          url,
        });
      }
      batch = json.results.map((result) => checkVulnList(result, url));
    } catch (err) {
      const reason = err instanceof ExternalError ? err.kind : 'network';
      for (const pair of chunk) failedByKey.set(pairKey(pair.name, pair.version), reason);
      continue;
    }

    for (let i = 0; i < chunk.length; i += 1) {
      const pair = chunk[i];
      const key = pairKey(pair.name, pair.version);
      const page = batch[i];
      try {
        const rest = page.nextPageToken
          ? await followPages(pair, page.nextPageToken, { fetchImpl, config })
          : [];
        idsByKey.set(key, [...page.ids, ...rest]);
      } catch (err) {
        failedByKey.set(key, err instanceof ExternalError ? err.kind : 'network');
      }
    }
  }
  return { idsByKey, failedByKey };
}

// Full record for one advisory id. Throws ExternalError on any failure.
export async function getVulnerability(id, options = {}) {
  const config = options.config ?? scanConfig;
  if (typeof id !== 'string' || !VULN_ID_PATTERN.test(id)) {
    throw new ExternalError('malformed', 'Invalid advisory id');
  }
  const url = `${config.osv.baseUrl}/vulns/${encodeURIComponent(id)}`;
  const { json } = await fetchJson(url, {
    fetchImpl: options.fetchImpl ?? globalThis.fetch,
    timeoutMs: config.osv.detailTimeoutMs,
    retries: config.osv.detailRetries,
    backoffMs: config.osv.detailBackoffMs,
  });
  if (typeof json?.id !== 'string') {
    throw new ExternalError('malformed', 'Advisory has no id', { url });
  }
  return json;
}

// Fetches records for unique ids with bounded concurrency. Returns Map<id, { record } | { error }>.
export async function fetchVulnerabilities(ids, options = {}) {
  const config = options.config ?? scanConfig;
  const settled = await mapWithConcurrency(ids, config.osv.detailConcurrency, (id) =>
    getVulnerability(id, options),
  );
  const byId = new Map();
  ids.forEach((id, index) => {
    const outcome = settled[index];
    byId.set(
      id,
      outcome.status === 'fulfilled'
        ? { record: outcome.value }
        : { error: outcome.reason instanceof ExternalError ? outcome.reason.kind : 'network' },
    );
  });
  return byId;
}

function affectedFor(record, name) {
  return (record.affected ?? []).filter(
    (entry) => entry?.package?.ecosystem === 'npm' && entry?.package?.name === name,
  );
}

function fixedVersionsFor(affected) {
  const found = new Set();
  for (const entry of affected) {
    for (const range of entry.ranges ?? []) {
      if (!['SEMVER', 'ECOSYSTEM'].includes(range?.type)) continue;
      for (const event of range.events ?? []) {
        if (typeof event?.fixed === 'string' && semver.valid(event.fixed)) found.add(event.fixed);
      }
    }
  }
  return [...found].sort(semver.compare);
}

const EVENT_KINDS = ['introduced', 'fixed', 'last_affected'];

// Walks one range's events (sorted by version) into intervals of affected versions.
function intervalsFromEvents(events) {
  const intervals = [];
  let start = null;
  for (const event of events) {
    if (event.kind === 'introduced') {
      if (start === null) start = event.version;
    } else if (event.kind === 'fixed') {
      if (start !== null)
        intervals.push({ introduced: start, end: event.version, endInclusive: false });
      start = null;
    } else if (event.kind === 'last_affected') {
      if (start !== null)
        intervals.push({ introduced: start, end: event.version, endInclusive: true });
      start = null;
    }
  }
  if (start !== null) intervals.push({ introduced: start, end: null, endInclusive: false });
  return intervals;
}

// Affected version intervals for one package, or null when they cannot be evaluated with certainty.
// null means: a range has a non-semver version, or no semver range exists for the package.
export function affectedRangesFor(affected) {
  const intervals = [];
  let unreadable = false;
  for (const entry of affected) {
    for (const range of entry.ranges ?? []) {
      if (!['SEMVER', 'ECOSYSTEM'].includes(range?.type)) continue;
      const events = [];
      for (const event of range.events ?? []) {
        const kind = EVENT_KINDS.find((k) => typeof event?.[k] === 'string');
        if (!kind) continue;
        const version = event[kind] === '0' ? '0.0.0' : event[kind];
        if (!semver.valid(version)) {
          unreadable = true;
          continue;
        }
        events.push({ kind, version });
      }
      events.sort(
        (a, b) =>
          semver.compare(a.version, b.version) ||
          Number(a.kind !== 'introduced') - Number(b.kind !== 'introduced'),
      );
      intervals.push(...intervalsFromEvents(events));
    }
  }
  if (unreadable || intervals.length === 0) return null;
  return intervals;
}

function databaseLabelFor(record, affected) {
  for (const entry of affected) {
    const label = entry.database_specific?.severity ?? entry.ecosystem_specific?.severity;
    if (label) return label;
  }
  return record.database_specific?.severity ?? null;
}

// OSV "MAL-" records describe malicious packages, not vulnerabilities. The ID or an alias may carry the prefix.
function isMaliciousRecord(record) {
  return [record.id, ...(record.aliases ?? [])].some(
    (value) => typeof value === 'string' && value.startsWith('MAL-'),
  );
}

// Returns a normalized advisory for one package, or null when the advisory is withdrawn.
// A malicious advisory is always critical. fixedVersions only ever holds versions the advisory states.
export function normalizeVulnerability(record, { name }) {
  if (record.withdrawn) return null;

  const affected = affectedFor(record, name);
  const malicious = isMaliciousRecord(record);
  const resolved = resolveSeverity({
    severityEntries: [...(record.severity ?? []), ...affected.flatMap((e) => e.severity ?? [])],
    databaseLabel: databaseLabelFor(record, affected),
  });
  const { severity, severitySource } = malicious
    ? { severity: 'critical', severitySource: 'malicious' }
    : resolved;

  const aliases = (record.aliases ?? []).filter((alias) => typeof alias === 'string');
  aliases.sort((a, b) => Number(b.startsWith('CVE-')) - Number(a.startsWith('CVE-')));

  const references = (record.references ?? [])
    .filter((ref) => typeof ref?.url === 'string')
    .map((ref) => ({ type: typeof ref.type === 'string' ? ref.type : null, url: ref.url }));

  return {
    osvId: record.id,
    aliases,
    summary: typeof record.summary === 'string' ? record.summary : null,
    severity,
    severitySource,
    malicious,
    fixedVersions: fixedVersionsFor(affected),
    affectedRanges: affectedRangesFor(affected),
    references,
    modified: typeof record.modified === 'string' ? record.modified : null,
  };
}
