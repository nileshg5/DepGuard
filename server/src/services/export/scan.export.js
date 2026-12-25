import { Finding } from '../../models/finding.model.js';
import { getProject } from '../project.service.js';
import { getScan } from '../scan/scan.service.js';
import { getFixAdvice } from '../scan/fix.service.js';
import { triagesByFingerprint, viewFor } from '../triage/triage.lookup.js';

// Plain-English labels, the same wording the web app uses.
const CHECK_LABELS = {
  osv: 'Vulnerability database (OSV)',
  'npm-registry': 'npm registry',
  'npm-downloads': 'npm download counts',
};
const STATUS_LABELS = {
  completed: 'Completed',
  partial: 'Incomplete',
  failed: 'Failed',
  running: 'Running',
};
const COVERAGE_LABELS = { ok: 'Checked', partial: 'Partly checked', failed: 'Did not answer' };
const ACTION_REASONS = {
  'no-fixed-version': 'The advisory names no fixed version, so no version is suggested.',
  'no-safe-version': 'No known version is safe according to the advisories, so none is suggested.',
  'invalid-name': 'The package name is not valid, so no command is given.',
  'unverifiable-ranges':
    'The advisory version ranges could not be read, so no version is suggested.',
  'advisories-not-read':
    'Some advisories for this package could not be read, so no version is suggested. Run the scan again for a complete answer.',
};

export function gapText(reason) {
  if (!reason) return 'Not checked';
  if (reason === 'lookup limit reached') return 'Too many packages to look up in one scan';
  if (reason === 'no public download data') return 'npm has no download data for this package';
  if (reason.startsWith('osv-detail:')) return 'Advisory details did not load';
  if (reason.startsWith('osv:')) return 'The vulnerability database did not answer';
  if (reason.startsWith('registry:')) return 'The npm registry did not answer';
  if (reason.startsWith('downloads:')) return 'The npm download counts did not answer';
  return 'Not checked';
}

function adviceText(item) {
  if (item.action === 'remove')
    return 'Remove this package. No safe version is suggested for a malicious package.';
  if (item.action === 'upgrade') {
    const major = item.majorChange ? ' (major version change: expect breaking changes)' : '';
    return `Upgrade to ${item.suggestedVersion}${major}.`;
  }
  return ACTION_REASONS[item.reason] ?? 'No suggestion for this package.';
}

// Warning text for the top of the export, from the scan status. Null for a completed scan.
function warningFor(scan) {
  if (scan.status === 'partial') {
    return {
      title: 'This scan is incomplete.',
      body: 'Some packages were not checked, so the findings and the risk score may be missing problems.',
      error: null,
    };
  }
  if (scan.status === 'failed') {
    return {
      title: 'This scan could not check the packages.',
      body: 'No result from this scan says a package is safe. Run the scan again later.',
      error: scan.error ?? null,
    };
  }
  if (scan.status === 'running') {
    return { title: 'This scan is still running.', body: null, error: null };
  }
  return null;
}

// Everything the export needs, as one plain object. No AI explanation data is read here.
export async function buildScanReport({ ownerId, projectId, scanId }) {
  const project = await getProject(ownerId, projectId);
  const scan = await getScan(ownerId, projectId, scanId);
  const findings = await Finding.find({ scan: scan.id, owner: ownerId, project: projectId })
    .sort({ score: -1, _id: -1 })
    .lean();
  const triages = await triagesByFingerprint(
    projectId,
    findings.map((finding) => finding.fingerprint),
  );
  const advice = await getFixAdvice(ownerId, projectId, scan.id);

  const coverage = (scan.coverage ?? []).map((item) => ({
    check: item.check,
    label: CHECK_LABELS[item.check] ?? item.check,
    status: COVERAGE_LABELS[item.status] ?? item.status,
    notChecked: (item.notChecked ?? []).map((gap) => ({
      name: gap.name,
      version: gap.version,
      reason: gap.reason,
      text: gapText(gap.reason),
    })),
  }));

  const counts = scan.counts ?? {};
  const bySeverity = counts.bySeverity ?? {};
  return {
    project: { name: project.name, description: project.description ?? null },
    scan: {
      id: scan.id,
      status: scan.status,
      statusLabel: STATUS_LABELS[scan.status] ?? scan.status,
      approximate: Boolean(scan.approximate),
      riskScore: scan.riskScore ?? null,
      date: (scan.startedAt ?? scan.createdAt).toISOString(),
      error: scan.error ?? null,
      counts: {
        packages: counts.packages ?? 0,
        direct: counts.direct ?? 0,
        vulnerablePackages: counts.vulnerablePackages ?? 0,
        findings: counts.findings ?? 0,
        signals: counts.signals ?? 0,
        bySeverity: {
          critical: bySeverity.critical ?? 0,
          high: bySeverity.high ?? 0,
          medium: bySeverity.medium ?? 0,
          low: bySeverity.low ?? 0,
          unknown: bySeverity.unknown ?? 0,
        },
      },
      coverage,
      // Every package the scan did not check, flattened for the warning at the top.
      notChecked: coverage.flatMap((item) =>
        item.notChecked.map((gap) => ({ check: item.label, ...gap })),
      ),
      warning: warningFor(scan),
    },
    findings: findings.map((finding) => {
      const view = viewFor(finding, triages, scan.createdAt);
      return {
        kind: finding.kind,
        signalKind: finding.signalKind,
        packageName: finding.packageName,
        versions: finding.versions,
        direct: finding.direct,
        dev: finding.dev,
        osvId: finding.osvId,
        severity: finding.severity,
        malicious: Boolean(finding.malicious),
        score: finding.score,
        summary: finding.summary ?? null,
        detail: finding.detail ?? null,
        fixedVersions: finding.fixedVersions ?? [],
        references: (finding.references ?? []).map((ref) => ({ type: ref.type, url: ref.url })),
        status: view.status,
        reopened: view.reopened,
        escalated: view.escalated,
      };
    }),
    fixAdvice: {
      disclaimer: advice.disclaimer,
      items: advice.items.map((item) => ({
        packageName: item.packageName,
        installed: item.installed,
        dependency: item.dependency,
        action: item.action,
        suggestedVersion: item.suggestedVersion ?? null,
        command: item.command ?? null,
        override: item.override ?? null,
        malicious: Boolean(item.malicious),
        text: adviceText(item),
      })),
    },
  };
}
