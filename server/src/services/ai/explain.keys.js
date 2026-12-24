import { createHash } from 'node:crypto';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// Versions are sorted and de-duplicated so the same set always gives the same key.
function normalizeVersions(versions) {
  return [...new Set(versions)].sort();
}

// Cache key: one answer per advisory, package, set of installed versions and model.
export function explanationKey({ advisoryId, packageName, versions, model }) {
  return sha256(JSON.stringify([advisoryId, packageName, normalizeVersions(versions), model]));
}

// Digest of the advisory data the explanation is written from. Changing any of these changes it.
export function advisoryDigest({ summary, severity, fixedVersions }) {
  return sha256(
    JSON.stringify({
      summary: summary ?? null,
      severity: severity ?? null,
      fixedVersions: [...(fixedVersions ?? [])].sort(),
    }),
  );
}
