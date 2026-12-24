import { Router } from 'express';
import * as compareController from '../controllers/compare.controller.js';
import { createRequireAuth } from '../middleware/auth.js';
import { requireOwnedProject } from '../middleware/ownedProject.js';
import { validate } from '../middleware/validate.js';
import { compareParamsSchema, compareQuerySchema } from '../validators/compare.validators.js';

// GET /api/projects/:projectId/compare?base=<scanId>&head=<scanId>
export function createCompareRouter({ jwtSecret }) {
  const router = Router({ mergeParams: true });
  router.use(createRequireAuth({ jwtSecret }));

  router.get(
    '/',
    validate({ params: compareParamsSchema, query: compareQuerySchema }),
    requireOwnedProject,
    compareController.compareScans,
  );

  return router;
}
