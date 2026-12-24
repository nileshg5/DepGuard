import { Finding } from '../../models/finding.model.js';
import { Triage } from '../../models/triage.model.js';
import { AppError } from '../../utils/AppError.js';
import { getScan } from '../scan/scan.service.js';

export const HISTORY_LIMIT = 20;

const findingNotFound = () => new AppError(404, 'NOT_FOUND', 'Finding not found');

// Writes one triage decision per fingerprint. Findings that share a fingerprint (the same
// problem seen in two scans) get one record and one history entry.
async function applyDecision(findings, ownerId, projectId, { status, reason, note }) {
  const now = new Date();
  const firstByFingerprint = new Map();
  for (const finding of findings) {
    if (!firstByFingerprint.has(finding.fingerprint)) {
      firstByFingerprint.set(finding.fingerprint, finding);
    }
  }

  for (const finding of firstByFingerprint.values()) {
    const ignored = status === 'ignored';
    await Triage.findOneAndUpdate(
      { project: projectId, fingerprint: finding.fingerprint },
      {
        $set: {
          owner: ownerId,
          packageName: finding.packageName,
          kind: finding.kind,
          status,
          reason: reason ?? null,
          note: note ?? null,
          updatedBy: ownerId,
          fixedAt: status === 'fixed' ? now : null,
          severityAtDecision: ignored ? (finding.severity ?? null) : null,
          maliciousAtDecision: ignored ? Boolean(finding.malicious) : false,
        },
        $push: {
          history: {
            $each: [{ status, reason: reason ?? null, note: note ?? null, by: ownerId, at: now }],
            $slice: -HISTORY_LIMIT,
          },
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );
  }
}

export async function setFindingTriage({ ownerId, projectId, scanId, findingId, decision }) {
  const scan = await getScan(ownerId, projectId, scanId);
  const finding = await Finding.findOne({
    _id: findingId,
    scan: scan.id,
    owner: ownerId,
    project: projectId,
  });
  if (!finding) throw findingNotFound();
  await applyDecision([finding], ownerId, projectId, decision);
  return finding;
}

// All or nothing: if any id is not one of this user's findings in this project, nothing changes.
export async function setFindingsTriage({ ownerId, projectId, findingIds, decision }) {
  const unique = [...new Set(findingIds)];
  const findings = await Finding.find({
    _id: { $in: unique },
    owner: ownerId,
    project: projectId,
  });
  if (findings.length !== unique.length) throw findingNotFound();
  await applyDecision(findings, ownerId, projectId, decision);
  return findings.length;
}
