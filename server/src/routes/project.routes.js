import { Router } from 'express';
import * as projectController from '../controllers/project.controller.js';
import { createRequireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { idParamsSchema, paginationQuerySchema } from '../validators/common.validators.js';
import {
  createProjectBodySchema,
  updateProjectBodySchema,
} from '../validators/project.validators.js';

export function createProjectRouter(config) {
  const router = Router();

  router.use(createRequireAuth(config));

  router.post('/', validate({ body: createProjectBodySchema }), projectController.createProject);
  router.get('/', validate({ query: paginationQuerySchema }), projectController.listProjects);
  router.get('/:id', validate({ params: idParamsSchema }), projectController.getProject);
  router.patch(
    '/:id',
    validate({ params: idParamsSchema, body: updateProjectBodySchema }),
    projectController.updateProject,
  );
  router.delete('/:id', validate({ params: idParamsSchema }), projectController.deleteProject);

  return router;
}
