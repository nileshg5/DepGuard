import semver from 'semver';

const NAME_PATTERN = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;
const MAX_NAME_LENGTH = 214;
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

export function isValidPackageName(name) {
  if (typeof name !== 'string' || name.length > MAX_NAME_LENGTH) return false;
  if (!NAME_PATTERN.test(name)) return false;
  return !name.split('/').some((segment) => FORBIDDEN_SEGMENTS.has(segment));
}

export function isValidExactVersion(version) {
  return typeof version === 'string' && semver.valid(version) !== null;
}
