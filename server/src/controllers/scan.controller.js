import * as scanService from '../services/scan/scan.service.js';
import { toFinding, toScanSummary } from '../utils/serializers.js';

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
  res.json({ items: items.map(toFinding), page, limit, total });
}
