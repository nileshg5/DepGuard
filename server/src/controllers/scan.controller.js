import * as scanService from '../services/scan/scan.service.js';
import * as triageService from '../services/triage/triage.service.js';
import { triagesByFingerprint, viewFor } from '../services/triage/triage.lookup.js';
import { toFinding, toScanSummary } from '../utils/serializers.js';

// A finding as the API returns it: its stored fields plus the effective triage view.
const toFindingWithView = ({ finding, view }) => ({ ...toFinding(finding), ...view });

export function createScanHandler(scanOptions) {
  return async function createScan(req, res) {
    const scan = await scanService.createScan({
      ownerId: req.user.id,
      projectId: req.validated.params.projectId,
      uploadId: req.validated.params.uploadId,
      scanOptions,
    });
    res.status(201).json({ scan: toScanSummary(scan) });
  };
}

export async function listScans(req, res) {
  const { items, page, limit, total } = await scanService.listScans(
    req.user.id,
    req.validated.params.projectId,
    req.validated.query,
  );
  res.json({ items: items.map(toScanSummary), page, limit, total });
}

export async function getScan(req, res) {
  const scan = await scanService.getScan(
    req.user.id,
    req.validated.params.projectId,
    req.validated.params.scanId,
  );
  res.json({ scan: toScanSummary(scan) });
}

export async function listFindings(req, res) {
  const { items, page, limit, total } = await scanService.listFindings(
    req.user.id,
    req.validated.params.projectId,
    req.validated.params.scanId,
    req.validated.query,
  );
  res.json({ items: items.map(toFindingWithView), page, limit, total });
}

// PATCH /api/projects/:projectId/scans/:scanId/findings/:findingId
export async function setFindingTriage(req, res) {
  const { projectId, scanId, findingId } = req.validated.params;
  const finding = await triageService.setFindingTriage({
    ownerId: req.user.id,
    projectId,
    scanId,
    findingId,
    decision: req.validated.body,
  });
  const scan = await scanService.getScan(req.user.id, projectId, scanId);
  const triages = await triagesByFingerprint(projectId, [finding.fingerprint]);
  res.json({
    finding: toFindingWithView({ finding, view: viewFor(finding, triages, scan.createdAt) }),
  });
}

// POST /api/projects/:projectId/findings/triage
export async function setFindingsTriage(req, res) {
  const { findingIds, ...decision } = req.validated.body;
  const updated = await triageService.setFindingsTriage({
    ownerId: req.user.id,
    projectId: req.validated.params.projectId,
    findingIds,
    decision,
  });
  res.json({ updated });
}
