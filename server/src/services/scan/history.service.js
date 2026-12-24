import { Scan } from '../../models/scan.model.js';
import { failStaleScans } from './scan.cleanup.js';

export const DEFAULT_HISTORY_LIMIT = 50;
export const MAX_HISTORY_LIMIT = 200;

// The most recent `limit` scans of a project, oldest first, each with its change in risk score
// from the scan before it in this list (null for the first).
export async function listHistory(ownerId, projectId, { limit = DEFAULT_HISTORY_LIMIT } = {}) {
  await failStaleScans({ projectId });
  const recent = await Scan.find({ owner: ownerId, project: projectId })
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .lean();
  const ordered = recent.reverse();

  // A failed or running scan has no meaningful score, so it never takes part in a delta.
  const scored = (scan) => scan.status === 'completed' || scan.status === 'partial';

  return ordered.map((scan, index) => {
    const previous = index > 0 ? ordered[index - 1] : null;
    const comparable = previous && scored(scan) && scored(previous);
    return {
      scanId: scan._id.toString(),
      uploadId: scan.upload.toString(),
      status: scan.status,
      approximate: scan.approximate,
      startedAt: scan.startedAt,
      finishedAt: scan.finishedAt ?? null,
      riskScore: scan.riskScore,
      riskDelta: comparable ? scan.riskScore - previous.riskScore : null,
      vulnerabilities: scan.counts?.vulnerabilities ?? 0,
      vulnerablePackages: scan.counts?.vulnerablePackages ?? 0,
    };
  });
}
