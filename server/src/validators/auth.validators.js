import { z } from 'zod';

const BCRYPT_MAX_BYTES = 72;

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= BCRYPT_MAX_BYTES,
    `Password must be at most ${BCRYPT_MAX_BYTES} bytes`,
  );

const emailSchema = z.string().trim().toLowerCase().max(254).email('Invalid email address');

export const registerBodySchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: emailSchema,
  password: passwordSchema,
});

export const loginBodySchema = z.strictObject({
  email: emailSchema,
  password: passwordSchema,
});
