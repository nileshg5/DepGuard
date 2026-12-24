import semver from 'semver';
import { scanConfig } from '../../config/scan.config.js';
import { Finding } from '../../models/finding.model.js';
import { Scan } from '../../models/scan.model.js';
import { fingerprintFor } from './fingerprint.js';
import { checkNpmPackage } from './npm.client.js';
import { fetchVulnerabilities, normalizeVulnerability, pairKey, queryBatch } from './osv.client.js';
import { mapWithConcurrency } from './http.js';
import { scoreFinding, scoreScan } from './riskScore.js';

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1, unknown: 0 };

// One entry per unique name@version. A pair is dev only if every occurrence is dev.
function uniquePairs(dependencies) {
  const byKey = new Map();
  for (const dep of dependencies) {
    const key = pairKey(dep.name, dep.version);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { name: dep.name, version: dep.version, direct: dep.direct, dev: dep.dev });
    } else {
      existing.direct = existing.direct || dep.direct;
      existing.dev = existing.dev && dep.dev;
    }
  }
  return [...byKey.values()];
}

function gapStatus(total, failed, gapped) {
  if (total === 0) return 'ok';
  if (failed === total) return 'failed';
  return gapped > 0 ? 'partial' : 'ok';
}

// OSV: batch query, then detail fetch for each unique advisory id.
async function checkOsv(pairs, ctx) {
  const { idsByKey, failedByKey } = await queryBatch(pairs, ctx);
  const allIds = [...new Set([...idsByKey.values()].flat())];
  const details = await fetchVulnerabilities(allIds, ctx);

  const candidates = [];
  const notChecked = [];
  for (const pair of pairs) {
    const key = pairKey(pair.name, pair.version);
    if (failedByKey.has(key)) {
      notChecked.push({
        name: pair.name,
        version: pair.version,
        reason: `osv:${failedByKey.get(key)}`,
      });
      continue;
    }
    let gap = null;
    for (const id of idsByKey.get(key) ?? []) {
      const detail = details.get(id);
      if (detail.error) {
        gap = gap ?? `osv-detail:${detail.error}`;
        continue;
      }
      const advisory = normalizeVulnerability(detail.record, { name: pair.name });
      if (advisory) candidates.push({ pair, advisory });
    }
    if (gap) notChecked.push({ name: pair.name, version: pair.version, reason: gap });
  }

  const failed = pairs.filter((pair) => failedByKey.has(pairKey(pair.name, pair.version))).length;
  const status = gapStatus(pairs.length, failed, notChecked.length);
  return {
    candidates: candidates.map(({ pair, advisory }) => ({
      kind: 'vulnerability',
      key: advisory.osvId,
      packageName: pair.name,
      version: pair.version,
      direct: pair.direct,
      dev: pair.dev,
      ...advisory,
      detail: null,
    })),
    coverage: { check: 'osv', status, notChecked },
  };
}

// npm: one direct dependency per name, bounded by the lookup cap.
async function checkNpm(lookups, ctx) {
  const { config } = ctx;
  const checked = lookups.slice(0, config.npm.maxLookups);
  const overflow = lookups.slice(config.npm.maxLookups);

  const results = await mapWithConcurrency(checked, config.npm.concurrency, (pair) =>
    checkNpmPackage({ name: pair.name, version: pair.version }, ctx),
  );

  const registryGaps = [];
  const downloadGaps = [];
  let registryFailed = 0;
  let downloadsFailed = 0;
  const candidates = [];
  results.forEach((outcome, index) => {
    const pair = checked[index];
    const where = { name: pair.name, version: pair.version };
    if (outcome.status === 'rejected') {
      registryGaps.push({ ...where, reason: 'registry:internal' });
      downloadGaps.push({ ...where, reason: 'downloads:internal' });
      registryFailed += 1;
      downloadsFailed += 1;
      return;
    }
    const check = outcome.value;
    if (check.registry.status === 'failed') {
      registryGaps.push({ ...where, reason: `registry:${check.registry.reason}` });
      registryFailed += 1;
    }
    // An unknown package (404) is a gap in the data, not a failed request.
    if (check.downloads.status === 'not-found') {
      downloadGaps.push({ ...where, reason: 'no public download data' });
    } else if (check.downloads.status === 'failed') {
      downloadGaps.push({ ...where, reason: `downloads:${check.downloads.reason}` });
      downloadsFailed += 1;
    }
    for (const signal of check.signals) {
      candidates.push({
        kind: 'signal',
        key: `signal/${signal.kind}`,
        packageName: pair.name,
        version: pair.version,
        direct: true,
        dev: pair.dev,
        signalKind: signal.kind,
        detail: signal.detail,
      });
    }
  });

  for (const pair of overflow) {
    const where = { name: pair.name, version: pair.version, reason: 'lookup limit reached' };
    registryGaps.push(where);
    downloadGaps.push(where);
  }

  return {
    candidates,
    // Usable only when at least one checked lookup got an answer.
    registryUsable: checked.length > registryFailed,
    coverage: [
      {
        check: 'npm-registry',
        status: gapStatus(lookups.length, registryFailed, registryGaps.length),
        notChecked: registryGaps,
      },
      {
        check: 'npm-downloads',
        status: gapStatus(lookups.length, downloadsFailed, downloadGaps.length),
        notChecked: downloadGaps,
      },
    ],
  };
}

function maxSeverity(a, b) {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

// Findings with the same fingerprint (one advisory or signal for one package) are merged.
function mergeCandidates(candidates, { projectId, approximate }) {
  const merged = new Map();
  for (const candidate of candidates) {
    const fingerprint = fingerprintFor({
      projectId: String(projectId),
      ecosystem: 'npm',
      packageName: candidate.packageName,
      key: candidate.key,
    });
    const current = merged.get(fingerprint);
    if (!current) {
      merged.set(fingerprint, {
        ...candidate,
        fingerprint,
        versions: [candidate.version],
        aliases: [...(candidate.aliases ?? [])],
        fixedVersions: [...(candidate.fixedVersions ?? [])],
        references: [...(candidate.references ?? [])],
      });
      continue;
    }
    current.versions = [...new Set([...current.versions, candidate.version])];
    current.direct = current.direct || candidate.direct;
    current.dev = current.dev && candidate.dev;
    if (candidate.malicious) {
      current.malicious = true;
      current.severitySource = 'malicious';
    }
    if (candidate.severity) current.severity = maxSeverity(current.severity, candidate.severity);
    current.aliases = [...new Set([...current.aliases, ...(candidate.aliases ?? [])])];
    current.fixedVersions = [
      ...new Set([...current.fixedVersions, ...(candidate.fixedVersions ?? [])]),
    ].sort(semver.compare);
    const urls = new Set(current.references.map((ref) => ref.url));
    for (const ref of candidate.references ?? []) {
      if (!urls.has(ref.url)) current.references.push(ref);
    }
  }

  return [...merged.values()].map((finding) => {
    const severity = finding.kind === 'vulnerability' ? finding.severity : null;
    return {
      ...finding,
      severity,
      versions: finding.versions.sort(semver.compare),
      approximate,
      malicious: finding.malicious === true,
      score: scoreFinding({
        severity,
        signalKind: finding.signalKind ?? null,
        direct: finding.direct,
        dev: finding.dev,
        malicious: finding.malicious === true,
      }),
    };
  });
}

function countsFor(findings, pairs) {
  const vulnerabilities = findings.filter((f) => f.kind === 'vulnerability');
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
  for (const finding of vulnerabilities) bySeverity[finding.severity] += 1;
  return {
    packages: pairs.length,
    direct: pairs.filter((pair) => pair.direct).length,
    vulnerablePackages: new Set(vulnerabilities.map((f) => f.packageName)).size,
    findings: findings.length,
    vulnerabilities: vulnerabilities.length,
    signals: findings.length - vulnerabilities.length,
    bySeverity,
  };
}

// Overall status: "failed" when no source gave a usable answer; "partial" when any gap is recorded.
function statusFor(coverage, { osvUsable, npmUsable }) {
  if (!osvUsable && !npmUsable) return 'failed';
  const gap = coverage.some((item) => item.status !== 'ok' || item.notChecked.length > 0);
  return gap ? 'partial' : 'completed';
}

export async function runScan({ upload, projectId, ownerId, options = {} }) {
  const config = options.config ?? scanConfig;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? Date.now();
  const uploadId = upload._id;

  const scan = await Scan.create({
    project: projectId,
    owner: ownerId,
    upload: uploadId,
    status: 'running',
    approximate: upload.approximate,
    startedAt: new Date(),
  });

  try {
    const pairs = uniquePairs(upload.dependencies);
    const lookups = [...new Map(pairs.filter((p) => p.direct).map((p) => [p.name, p])).values()];
    const ctx = { config, fetchImpl, now };

    const osv = await checkOsv(pairs, ctx);
    const npm = await checkNpm(lookups, ctx);
    const findings = mergeCandidates([...osv.candidates, ...npm.candidates], {
      projectId,
      approximate: upload.approximate,
      config,
    });

    const coverage = [osv.coverage, ...npm.coverage];
    const osvUsable = osv.coverage.status !== 'failed';
    const npmUsable = npm.registryUsable;
    const status = statusFor(coverage, { osvUsable, npmUsable });
    const riskScore = scoreScan(findings.map((f) => f.score));
    const counts = countsFor(findings, pairs);

    if (findings.length > 0) {
      await Finding.insertMany(
        findings.map((f) => ({
          scan: scan._id,
          project: projectId,
          owner: ownerId,
          upload: uploadId,
          fingerprint: f.fingerprint,
          kind: f.kind,
          signalKind: f.signalKind ?? null,
          ecosystem: 'npm',
          packageName: f.packageName,
          versions: f.versions,
          direct: f.direct,
          dev: f.dev,
          osvId: f.osvId ?? null,
          aliases: f.aliases,
          summary: f.summary ?? null,
          severity: f.severity,
          severitySource: f.severitySource ?? null,
          malicious: f.malicious,
          fixedVersions: f.fixedVersions,
          affectedRanges: f.affectedRanges ?? null,
          references: f.references,
          detail: f.detail ?? null,
          score: f.score,
          approximate: f.approximate,
        })),
      );
    }

    return await Scan.findByIdAndUpdate(
      scan._id,
      {
        status,
        riskScore,
        counts,
        coverage,
        packageNames: [...new Set(pairs.map((pair) => pair.name))],
        finishedAt: new Date(),
      },
      { returnDocument: 'after' },
    );
  } catch (err) {
    console.error('Scan failed:', err?.message ?? err);
    return Scan.findByIdAndUpdate(
      scan._id,
      { status: 'failed', error: 'Scan failed unexpectedly', finishedAt: new Date() },
      { returnDocument: 'after' },
    );
  }
}
