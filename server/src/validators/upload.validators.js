import { z } from 'zod';
import { objectIdSchema } from './common.validators.js';

export const projectParamsSchema = z.strictObject({ projectId: objectIdSchema });

export const uploadParamsSchema = z.strictObject({
  projectId: objectIdSchema,
  uploadId: objectIdSchema,
});
