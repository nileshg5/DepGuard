import semver from 'semver';
import { isPlainObject, invalidFile, parseJsonObject } from './json.js';
import { isValidPackageName } from './names.js';

const FILE_NAME = 'package.json';
const NON_REGISTRY_PREFIXES = [
  'git+',
  'git:',
  'git@',
  'github:',
  'gitlab:',
  'bitbucket:',
  'gist:',
  'file:',
  'link:',
  'workspace:',
  'portal:',
  'patch:',
  'http:',
  'https:',
];
const ALIAS_PREFIX = 'npm:';

const SECTIONS = [
  { key: 'dependencies', dev: false, optional: false },
  { key: 'optionalDependencies', dev: false, optional: true },
  { key: 'devDependencies', dev: true, optional: false },
];

function resolveAlias(name, spec) {
  if (!spec.startsWith(ALIAS_PREFIX)) return { target: name, range: spec };
  const rest = spec.slice(ALIAS_PREFIX.length);
  const at = rest.lastIndexOf('@');
  if (at <= 0) return { target: rest, range: '*' };
  return { target: rest.slice(0, at), range: rest.slice(at + 1) };
}

export function parsePackageJson(buffer) {
  const data = parseJsonObject(buffer, FILE_NAME);
  const seen = new Set();
  const dependencies = [];
  const skipped = [];

  for (const section of SECTIONS) {
    const declared = data[section.key];
    if (declared === undefined) continue;
    if (!isPlainObject(declared)) {
      throw invalidFile(`${FILE_NAME} ${section.key} must be an object`);
    }

    for (const [name, spec] of Object.entries(declared)) {
      if (!isValidPackageName(name)) {
        throw invalidFile(`${FILE_NAME} contains an invalid package name`);
      }
      if (typeof spec !== 'string') {
        throw invalidFile(`${FILE_NAME} has a non-string version for ${name}`);
      }
      if (seen.has(name)) continue;
      seen.add(name);

      if (NON_REGISTRY_PREFIXES.some((prefix) => spec.startsWith(prefix))) {
        skipped.push({ name, spec, reason: 'git, file, URL or workspace dependency' });
        continue;
      }

      const { target, range } = resolveAlias(name, spec);
      if (!isValidPackageName(target)) {
        throw invalidFile(`${FILE_NAME} contains an invalid alias target for ${name}`);
      }

      const minimum = semver.validRange(range) ? semver.minVersion(range) : null;
      if (!minimum) {
        skipped.push({ name, spec, reason: 'non-semver version specifier' });
        continue;
      }

      dependencies.push({
        name: target,
        version: minimum.version,
        declaredRange: spec,
        direct: true,
        dev: section.dev,
        optional: section.optional,
        path: null,
      });
    }
  }

  if (dependencies.length === 0) {
    throw invalidFile(`${FILE_NAME} contains no registry dependencies`);
  }

  return { dependencies, skipped };
}
