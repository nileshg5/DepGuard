import { Finding } from '../../models/finding.model.js';
import { Scan } from '../../models/scan.model.js';
import { Triage } from '../../models/triage.model.js';

// Longer than the worst case of a slow but live scan (every request timing out and retrying,
// about 50 minutes with the current timeouts), so a live scan is never failed by mistake.
export const STALE_SCAN_MS = 60 * 60 * 1000;
export const STALE_SCAN_ERROR = 'Scan did not finish; the server stopped during the scan.';

// Findings go first so no finding is left pointing at a deleted scan.
export async function deleteScansForUpload(uploadId) {
  await Finding.deleteMany({ upload: uploadId });
  await Scan.deleteMany({ upload: uploadId });
}

// Triage belongs to the project, not to a scan or upload, so it goes only with the project.
export async function deleteScansForProject(projectId) {
  await Finding.deleteMany({ project: projectId });
  await Scan.deleteMany({ project: projectId });
  await Triage.deleteMany({ project: projectId });
}

// A scan still "running" long after it started belongs to a process that died
// mid-scan. Mark it failed and drop its partial findings.
export async function failStaleScans({
  now = new Date(),
  maxAgeMs = STALE_SCAN_MS,
  projectId,
} = {}) {
  const filter = { status: 'running', startedAt: { $lt: new Date(now.getTime() - maxAgeMs) } };
  if (projectId) filter.project = projectId;
  const stale = await Scan.find(filter).select('_id').lean();
  if (stale.length === 0) return 0;
  const ids = stale.map((scan) => scan._id);
  await Finding.deleteMany({ scan: { $in: ids } });
  await Scan.updateMany(
    { _id: { $in: ids } },
    { $set: { status: 'failed', error: STALE_SCAN_ERROR, finishedAt: now } },
  );
  return ids.length;
}
