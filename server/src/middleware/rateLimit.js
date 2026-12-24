import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

const MINUTE = 60 * 1000;

export const DEFAULT_AUTH_RATE_LIMITS = {
  register: { windowMs: 60 * MINUTE, limit: 5 },
  login: { windowMs: 15 * MINUTE, limit: 10 },
};

function createLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
  });
}

export const DEFAULT_SCAN_RATE_LIMIT = { windowMs: 60 * MINUTE, limit: 20 };

export function createScanLimiter(limit = DEFAULT_SCAN_RATE_LIMIT) {
  return createLimiter(limit);
}

export function createAuthLimiters(limits = DEFAULT_AUTH_RATE_LIMITS) {
  return {
    register: createLimiter(limits.register),
    login: createLimiter(limits.login),
  };
}

// Limits each signed-in user (not each IP address). Must run after requireAuth.
export function createUserLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.user.id,
    handler: (req, res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Too many requests, try again later')),
  });
}
