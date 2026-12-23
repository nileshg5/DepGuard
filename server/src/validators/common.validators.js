import { z } from 'zod';

export const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid id');

export const idParamsSchema = z.strictObject({ id: objectIdSchema });

const positiveInt = z
  .string()
  .regex(/^[1-9]\d*$/, 'Must be a positive integer')
  .transform(Number);

export const paginationQuerySchema = z.strictObject({
  page: positiveInt.optional(),
  limit: positiveInt.pipe(z.number().max(100, 'Must be at most 100')).optional(),
});
