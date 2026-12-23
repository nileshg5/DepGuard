import { isValidExactVersion, isValidPackageName } from './names.js';
import { invalidFile, isPlainObject, parseJsonObject } from './json.js';

const FILE_NAME = 'package-lock.json';
const NODE_MODULES = 'node_modules/';
const NON_REGISTRY_VERSION_PREFIXES = [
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
  'http:',
  'https:',
];
const NON_REGISTRY_RESOLVED_PREFIXES = ['git+', 'git:', 'github:', 'file:', 'link:'];

const startsWithAny = (value, prefixes) => prefixes.some((prefix) => value.startsWith(prefix));

function nameFromLocation(location) {
  return location.slice(location.lastIndexOf(NODE_MODULES) + NODE_MODULES.length);
}

function declaredRootNames(rootEntry) {
  const names = new Set();
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const declared = rootEntry[section];
    if (isPlainObject(declared)) {
      for (const name of Object.keys(declared)) names.add(name);
    }
  }
  return names;
}

export function parseLockfile(buffer) {
  const data = parseJsonObject(buffer, FILE_NAME);

  if (data.lockfileVersion === 1) {
    throw invalidFile(
      `${FILE_NAME} lockfileVersion 1 is not supported; regenerate it with npm 7 or later`,
    );
  }
  if (data.lockfileVersion !== 2 && data.lockfileVersion !== 3) {
    throw invalidFile(`${FILE_NAME} lockfileVersion must be 2 or 3`);
  }
  if (!isPlainObject(data.packages)) {
    throw invalidFile(`${FILE_NAME} has no packages map`);
  }

  const rootEntry = isPlainObject(data.packages['']) ? data.packages[''] : {};
  const rootNames = declaredRootNames(rootEntry);
  const dependencies = [];
  const skipped = [];

  for (const [location, entry] of Object.entries(data.packages)) {
    if (location === '') continue;
    if (!isPlainObject(entry)) {
      throw invalidFile(`${FILE_NAME} has a malformed package entry`);
    }

    const isLinked = entry.link === true || !location.includes(NODE_MODULES);
    if (isLinked) {
      skipped.push({ name: location, spec: location, reason: 'workspace or linked package' });
      continue;
    }

    const name = typeof entry.name === 'string' ? entry.name : nameFromLocation(location);
    const version = entry.version;
    const resolved = typeof entry.resolved === 'string' ? entry.resolved : '';

    if (
      (typeof version === 'string' && startsWithAny(version, NON_REGISTRY_VERSION_PREFIXES)) ||
      startsWithAny(resolved, NON_REGISTRY_RESOLVED_PREFIXES)
    ) {
      skipped.push({ name, spec: version ?? resolved, reason: 'git, file or URL dependency' });
      continue;
    }

    if (!isValidPackageName(name)) {
      throw invalidFile(`${FILE_NAME} contains an invalid package name`);
    }
    if (!isValidExactVersion(version)) {
      throw invalidFile(`${FILE_NAME} contains an invalid version for ${name}`);
    }

    const isDirect =
      location === `${NODE_MODULES}${nameFromLocation(location)}` &&
      rootNames.has(nameFromLocation(location));
    dependencies.push({
      name,
      version,
      declaredRange: null,
      direct: isDirect,
      dev: entry.dev === true || entry.devOptional === true,
      optional: entry.optional === true || entry.devOptional === true,
      path: location,
    });
  }

  if (dependencies.length === 0) {
    throw invalidFile(`${FILE_NAME} contains no registry dependencies`);
  }

  return { dependencies, skipped };
}
