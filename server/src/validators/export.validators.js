import { z } from 'zod';

export const exportQuerySchema = z.strictObject({
  format: z.enum(['md', 'csv']),
});
