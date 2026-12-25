import { Router } from 'express';
import * as scanController from '../controllers/scan.controller.js';
import * as fixController from '../controllers/fix.controller.js';
import * as exportController from '../controllers/export.controller.js';
import { createExplainHandler } from '../controllers/explain.controller.js';
import { aiConfig } from '../config/ai.config.js';
import { createRequireAuth } from '../middleware/auth.js';
import { requireOwnedProject } from '../middleware/ownedProject.js';
import { createScanLimiter, createUserLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { uploadParamsSchema } from '../validators/upload.validators.js';
import {
  bulkTriageBodySchema,
  findingParamsSchema,
  findingsQuerySchema,
  findingTriageBodySchema,
  scanListParamsSchema,
  scanParamsSchema,
} from '../validators/scan.validators.js';
import { paginationQuerySchema } from '../validators/common.validators.js';
import { exportQuerySchema } from '../validators/export.validators.js';

// POST /api/projects/:projectId/uploads/:uploadId/scans
export function createScanUploadRouter({ jwtSecret, scanOptions, scanLimit }) {
  const router = Router({ mergeParams: true });
  router.use(createRequireAuth({ jwtSecret }));

  router.post(
    '/',
    createScanLimiter(scanLimit),
    validate({ params: uploadParamsSchema }),
    requireOwnedProject,
    scanController.createScanHandler(scanOptions),
  );

  return router;
}

// GET /api/projects/:projectId/scans and its sub-routes
export function createProjectScanRouter({ jwtSecret, groq, explainLimit }) {
  const router = Router({ mergeParams: true });
  router.use(createRequireAuth({ jwtSecret }));

  router.get(
    '/',
    validate({ params: scanListParamsSchema, query: paginationQuerySchema }),
    requireOwnedProject,
    scanController.listScans,
  );
  router.get(
    '/:scanId',
    validate({ params: scanParamsSchema }),
    requireOwnedProject,
    scanController.getScan,
  );
  router.get(
    '/:scanId/findings',
    validate({ params: scanParamsSchema, query: findingsQuerySchema }),
    requireOwnedProject,
    scanController.listFindings,
  );
  router.patch(
    '/:scanId/findings/:findingId',
    validate({ params: findingParamsSchema, body: findingTriageBodySchema }),
    requireOwnedProject,
    scanController.setFindingTriage,
  );

  router.get(
    '/:scanId/fix-advice',
    validate({ params: scanParamsSchema }),
    requireOwnedProject,
    fixController.getFixAdvice,
  );

  router.get(
    '/:scanId/export',
    validate({ params: scanParamsSchema, query: exportQuerySchema }),
    requireOwnedProject,
    exportController.exportScan,
  );

  // Per-user limit: counts cached answers too, so repeated clicks cannot spend the Groq quota.
  router.post(
    '/:scanId/findings/:findingId/explain',
    createUserLimiter(explainLimit ?? aiConfig.rateLimit),
    validate({ params: findingParamsSchema }),
    requireOwnedProject,
    createExplainHandler(groq),
  );

  return router;
}

// POST /api/projects/:projectId/findings/triage
export function createFindingTriageRouter({ jwtSecret }) {
  const router = Router({ mergeParams: true });
  router.use(createRequireAuth({ jwtSecret }));

  router.post(
    '/triage',
    validate({ params: scanListParamsSchema, body: bulkTriageBodySchema }),
    requireOwnedProject,
    scanController.setFindingsTriage,
  );

  return router;
}
