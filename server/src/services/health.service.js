import { isDbConnected } from '../config/db.js';

export function getHealthStatus() {
  const db = isDbConnected() ? 'connected' : 'disconnected';
  return {
    status: db === 'connected' ? 'ok' : 'degraded',
    server: 'up',
    db,
  };
}
