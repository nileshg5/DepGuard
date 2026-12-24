import { Finding } from '../../models/finding.model.js';
import { getScan } from './scan.service.js';

export const COMPARE_LIST_LIMIT = 200;

// Which coverage check produced a finding: OSV for advisories, the npm checks for signals.
const DOWNLOADS_SIGNALS = new Set(['low-downloads']);
export function checkFor(finding) {
  if (finding.kind === 'vulnerability') return 'osv';
  return DOWNLOADS_SIGNALS.has(finding.signalKind) ? 'npm-downloads' : 'npm-registry';
}

// True only when the scan really looked at this package for this check. A failed scan looked
// at nothing, and a package listed in the check's notChecked list was not looked at.
export function covers(scan, packageName, check) {
  if (scan.status === 'failed') return false;
  if (!scan.packageNames?.includes(packageName)) return false;
  const entry = scan.coverage?.find((c) => c.check === check);
  if (!entry) return false;
  return !entry.notChecked?.some((item) => item.name === packageName);
}

const item = (finding, extra = {}) => ({
  fingerprint: finding.fingerprint,
  packageName: finding.packageName,
  kind: finding.kind,
  signalKind: finding.signalKind ?? null,
  osvId: finding.osvId ?? null,
  severity: finding.severity ?? null,
  malicious: Boolean(finding.malicious),
  versions: finding.versions,
  direct: finding.direct,
  ...extra,
});

const bucket = (items) => ({
  count: items.length,
  truncated: items.length > COMPARE_LIST_LIMIT,
  items: items.slice(0, COMPARE_LIST_LIMIT),
});

async function loadFindings(scan) {
  return Finding.find({ scan: scan.id, owner: scan.owner, project: scan.project })
    .sort({ score: -1, _id: -1 })
    .lean();
}

const scanSummary = (scan) => ({
  scanId: scan.id,
  status: scan.status,
  riskScore: scan.riskScore,
  createdAt: scan.createdAt,
});

export async function compareScans(ownerId, projectId, baseId, headId) {
  const base = await getScan(ownerId, projectId, baseId);
  const head = await getScan(ownerId, projectId, headId);
  const [baseFindings, headFindings] = await Promise.all([loadFindings(base), loadFindings(head)]);

  const baseByFingerprint = new Map(baseFindings.map((f) => [f.fingerprint, f]));
  const headByFingerprint = new Map(headFindings.map((f) => [f.fingerprint, f]));
  const buckets = { new: [], resolved: [], notChecked: [], severityChanged: [], unchanged: [] };

  for (const finding of headFindings) {
    const before = baseByFingerprint.get(finding.fingerprint);
    if (!before) {
      // Not in base. It is only new if base looked for it; otherwise base simply did not see it.
      if (covers(base, finding.packageName, checkFor(finding))) {
        buckets.new.push(item(finding));
      } else {
        buckets.notChecked.push(item(finding, { reason: 'base-not-checked' }));
      }
    } else if (before.severity !== finding.severity) {
      buckets.severityChanged.push(
        item(finding, {
          fromSeverity: before.severity ?? null,
          toSeverity: finding.severity ?? null,
        }),
      );
    } else {
      buckets.unchanged.push(item(finding));
    }
  }

  for (const finding of baseFindings) {
    if (headByFingerprint.has(finding.fingerprint)) continue;
    if (covers(head, finding.packageName, checkFor(finding))) {
      buckets.resolved.push(item(finding));
    } else {
      // Gone from head, but head did not check it, so we cannot say it was fixed.
      buckets.notChecked.push(item(finding, { reason: 'head-not-checked' }));
    }
  }

  const bothScored = base.status !== 'failed' && head.status !== 'failed';
  return {
    base: scanSummary(base),
    head: scanSummary(head),
    riskDelta: bothScored ? head.riskScore - base.riskScore : null,
    categories: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, bucket(v)])),
  };
}
