import { buildScanReport } from '../services/export/scan.export.js';
import { renderMarkdown } from '../services/export/render.markdown.js';
import { renderCsv } from '../services/export/render.csv.js';
import { exportFilename } from '../services/export/safe.js';

const CONTENT_TYPES = {
  md: 'text/markdown; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
};

// GET /api/projects/:projectId/scans/:scanId/export?format=md|csv
export async function exportScan(req, res) {
  const { projectId, scanId } = req.validated.params;
  const { format } = req.validated.query;

  const report = await buildScanReport({ ownerId: req.user.id, projectId, scanId });
  const body = format === 'csv' ? renderCsv(report) : renderMarkdown(report);

  res.setHeader('Content-Type', CONTENT_TYPES[format]);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${exportFilename({
      projectName: report.project.name,
      scanId,
      format,
    })}"`,
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(body);
}
