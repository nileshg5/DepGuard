import { getHealthStatus } from '../services/health.service.js';

export function getHealth(req, res) {
  const health = getHealthStatus();
  const httpStatus = health.status === 'ok' ? 200 : 503;
  res.status(httpStatus).json(health);
}
