import { z } from 'zod';
import { objectIdSchema } from './common.validators.js';

export const compareParamsSchema = z.strictObject({ projectId: objectIdSchema });

export const compareQuerySchema = z.strictObject({
  base: objectIdSchema,
  head: objectIdSchema,
});
