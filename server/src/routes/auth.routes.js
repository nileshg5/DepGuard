import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { createRequireAuth } from '../middleware/auth.js';
import { createAuthLimiters } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { loginBodySchema, registerBodySchema } from '../validators/auth.validators.js';

export function createAuthRouter(config) {
  const router = Router();
  const controller = createAuthController(config);
  const limiters = createAuthLimiters(config.rateLimits);
  const requireAuth = createRequireAuth(config);

  router.post(
    '/register',
    limiters.register,
    validate({ body: registerBodySchema }),
    controller.register,
  );
  router.post('/login', limiters.login, validate({ body: loginBodySchema }), controller.login);
  router.get('/me', requireAuth, controller.me);

  return router;
}
