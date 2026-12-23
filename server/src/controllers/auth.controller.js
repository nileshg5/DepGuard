import * as authService from '../services/auth.service.js';
import { toPublicUser } from '../utils/serializers.js';

export function createAuthController(config) {
  return {
    async register(req, res) {
      const { user, token } = await authService.register(req.validated.body, config);
      res.status(201).json({ user: toPublicUser(user), token });
    },

    async login(req, res) {
      const { user, token } = await authService.login(req.validated.body, config);
      res.json({ user: toPublicUser(user), token });
    },

    me(req, res) {
      res.json({ user: toPublicUser(req.user) });
    },
  };
}
