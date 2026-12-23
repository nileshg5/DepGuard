import { z } from 'zod';

const name = z.string().trim().min(1, 'Name is required').max(100);
const description = z.string().trim().max(500);

export const createProjectBodySchema = z.strictObject({
  name,
  description: description.optional(),
});

export const updateProjectBodySchema = z
  .strictObject({
    name,
    description,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required');
