import { invalidFile } from './json.js';
import { parseLockfile } from './lockfile.js';
import { parsePackageJson } from './packageJson.js';

export const MAX_DEPENDENCIES = 5000;

function summarise(dependencies, skipped) {
  const direct = dependencies.filter((dep) => dep.direct).length;
  return {
    total: dependencies.length,
    direct,
    transitive: dependencies.length - direct,
    dev: dependencies.filter((dep) => dep.dev).length,
    optional: dependencies.filter((dep) => dep.optional).length,
    skipped: skipped.length,
  };
}

export function parseUploadFiles({ packageJson, packageLock }) {
  let parsed;
  let sourceType;
  let approximate;

  if (packageLock) {
    parsed = parseLockfile(packageLock);
    sourceType = 'lockfile';
    approximate = false;
    if (packageJson) parsePackageJson(packageJson);
  } else if (packageJson) {
    parsed = parsePackageJson(packageJson);
    sourceType = 'package.json';
    approximate = true;
  } else {
    throw invalidFile('upload package.json or package-lock.json');
  }

  if (parsed.dependencies.length > MAX_DEPENDENCIES) {
    throw invalidFile(`too many dependencies: at most ${MAX_DEPENDENCIES} are allowed`);
  }

  return {
    sourceType,
    approximate,
    dependencies: parsed.dependencies,
    skipped: parsed.skipped,
    counts: summarise(parsed.dependencies, parsed.skipped),
  };
}
