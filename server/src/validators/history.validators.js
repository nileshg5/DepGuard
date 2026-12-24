import { z } from 'zod';
import { objectIdSchema } from './common.validators.js';

export const historyParamsSchema = z.strictObject({ projectId: objectIdSchema });

export const historyQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
