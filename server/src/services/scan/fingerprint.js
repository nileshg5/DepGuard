import { createHash } from 'node:crypto';

// Stable across rescans and version changes: project + ecosystem + package + advisory id or signal kind.
// The installed version is deliberately left out, so an upgrade keeps the same fingerprint.
export function fingerprintFor({ projectId, ecosystem, packageName, key }) {
  return createHash('sha256')
    .update([projectId, ecosystem, packageName, key].join('|'))
    .digest('hex');
}
