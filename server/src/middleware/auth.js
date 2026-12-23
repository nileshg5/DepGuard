import { getUserById } from '../services/auth.service.js';
import { verifyToken } from '../services/token.service.js';
import { AppError } from '../utils/AppError.js';

const unauthorized = () => new AppError(401, 'UNAUTHORIZED', 'Authentication required');

export function createRequireAuth({ jwtSecret }) {
  return async function requireAuth(req, res, next) {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      return next(unauthorized());
    }

    let payload;
    try {
      payload = verifyToken(token, jwtSecret);
    } catch {
      return next(unauthorized());
    }

    const user = await getUserById(payload.sub);
    if (!user) {
      return next(unauthorized());
    }

    req.user = user;
    next();
  };
}
