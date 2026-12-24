import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common.validators.js';

export const SEVERITY_LEVELS = ['critical', 'high', 'medium', 'low', 'unknown'];

export const scanParamsSchema = z.strictObject({
  projectId: objectIdSchema,
  scanId: objectIdSchema,
});

export const scanListParamsSchema = z.strictObject({ projectId: objectIdSchema });

export const findingsQuerySchema = paginationQuerySchema.extend({
  severity: z.enum(SEVERITY_LEVELS).optional(),
  type: z.enum(['vulnerability', 'signal']).optional(),
});
