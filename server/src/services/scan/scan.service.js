import { Finding } from '../../models/finding.model.js';
import { Scan } from '../../models/scan.model.js';
import { AppError } from '../../utils/AppError.js';
import { getUpload } from '../upload.service.js';
import { runScan } from './scanner.js';
import { failStaleScans } from './scan.cleanup.js';
import { triagesByFingerprint, viewFor } from '../triage/triage.lookup.js';

const DEFAULT_PAGE_SIZE = 20;
const FINDING_SORT = { score: -1, _id: -1 };

const scanNotFound = () => new AppError(404, 'NOT_FOUND', 'Scan not found');

export async function createScan({ ownerId, projectId, uploadId, scanOptions }) {
  const upload = await getUpload(ownerId, projectId, uploadId);
  return runScan({ upload, projectId, ownerId, options: scanOptions });
}

export async function listScans(ownerId, projectId, { page = 1, limit = DEFAULT_PAGE_SIZE }) {
  await failStaleScans({ projectId });
  const filter = { owner: ownerId, project: projectId };
  const [items, total] = await Promise.all([
    Scan.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Scan.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

export async function getScan(ownerId, projectId, scanId) {
  await failStaleScans({ projectId });
  const scan = await Scan.findOne({ _id: scanId, owner: ownerId, project: projectId });
  if (!scan) throw scanNotFound();
  return scan;
}

// type: 'vulnerability' | 'signal'. Signals have no severity, so a severity filter drops them.
// status filters on the effective triage status, so it is applied after the triage lookup.
export async function listFindings(
  ownerId,
  projectId,
  scanId,
  { page = 1, limit = DEFAULT_PAGE_SIZE, severity, type, status },
) {
  const scan = await getScan(ownerId, projectId, scanId);
  const filter = { scan: scanId, owner: ownerId, project: projectId };
  if (severity) filter.severity = severity;
  if (type) filter.kind = type;
  const findings = await Finding.find(filter).sort(FINDING_SORT);
  const triages = await triagesByFingerprint(
    projectId,
    findings.map((finding) => finding.fingerprint),
  );
  const views = findings.map((finding) => ({
    finding,
    view: viewFor(finding, triages, scan.createdAt),
  }));
  const matching = status ? views.filter((entry) => entry.view.status === status) : views;
  const start = (page - 1) * limit;
  return {
    items: matching.slice(start, start + limit),
    page,
    limit,
    total: matching.length,
  };
}
