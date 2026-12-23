import { Router } from 'express';
import * as uploadController from '../controllers/upload.controller.js';
import { createRequireAuth } from '../middleware/auth.js';
import { requireOwnedProject } from '../middleware/ownedProject.js';
import { uploadFiles } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { paginationQuerySchema } from '../validators/common.validators.js';
import { projectParamsSchema, uploadParamsSchema } from '../validators/upload.validators.js';

export function createUploadRouter(config) {
  const router = Router({ mergeParams: true });

  router.use(createRequireAuth(config));

  router.post(
    '/',
    validate({ params: projectParamsSchema }),
    requireOwnedProject,
    uploadFiles,
    uploadController.createUpload,
  );
  router.get(
    '/',
    validate({ params: projectParamsSchema, query: paginationQuerySchema }),
    requireOwnedProject,
    uploadController.listUploads,
  );
  router.get(
    '/:uploadId',
    validate({ params: uploadParamsSchema }),
    requireOwnedProject,
    uploadController.getUpload,
  );
  router.delete(
    '/:uploadId',
    validate({ params: uploadParamsSchema }),
    requireOwnedProject,
    uploadController.deleteUpload,
  );

  return router;
}
