import { Router } from 'express';
import * as historyController from '../controllers/history.controller.js';
import { createRequireAuth } from '../middleware/auth.js';
import { requireOwnedProject } from '../middleware/ownedProject.js';
import { validate } from '../middleware/validate.js';
import { historyParamsSchema, historyQuerySchema } from '../validators/history.validators.js';

// GET /api/projects/:projectId/history
export function createHistoryRouter({ jwtSecret }) {
  const router = Router({ mergeParams: true });
  router.use(createRequireAuth({ jwtSecret }));

  router.get(
    '/',
    validate({ params: historyParamsSchema, query: historyQuerySchema }),
    requireOwnedProject,
    historyController.listHistory,
  );

  return router;
}
