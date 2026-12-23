import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseUploadFiles, MAX_DEPENDENCIES } from '../src/services/parsers/index.js';
import { parseLockfile } from '../src/services/parsers/lockfile.js';
import { parsePackageJson } from '../src/services/parsers/packageJson.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(path.join(here, 'fixtures', name));
const asBuffer = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));

function errorFrom(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('expected the function to throw');
}

function lockWith(packages) {
  return asBuffer({ lockfileVersion: 3, packages: { '': {}, ...packages } });
}

describe('parseLockfile', () => {
  it('parses a v3 lockfile with scoped, nested, alias and optional entries', () => {
    const { dependencies, skipped } = parseLockfile(fixture('lockfile-v3-basic.json'));

    expect(dependencies).toHaveLength(9);
    const byName = (name) => dependencies.filter((dep) => dep.name === name);

    expect(byName('lodash')[0]).toMatchObject({ version: '4.17.15', direct: true, dev: false });
    expect(byName('@scope/tool')[0]).toMatchObject({ version: '1.2.3', direct: true });
    const debugVersions = byName('debug').map((dep) => dep.version);
    expect(debugVersions.sort()).toEqual(['2.6.9', '4.3.4']);
    expect(byName('debug').every((dep) => dep.direct === false)).toBe(true);
    expect(byName('real-pkg')[0]).toMatchObject({
      version: '2.1.0',
      direct: true,
      path: 'node_modules/aliased',
    });
    expect(byName('minimist')[0]).toMatchObject({ version: '0.0.8', direct: true, dev: true });
    expect(byName('fsevents')[0]).toMatchObject({ optional: true, dev: false });
    expect(byName('devopt')[0]).toMatchObject({ dev: true, optional: true });
    expect(byName('ms')[0]).toMatchObject({ dev: true, direct: false });
    expect(dependencies.every((dep) => dep.declaredRange === null)).toBe(true);

    expect(skipped.map((item) => item.reason)).toEqual([
      'workspace or linked package',
      'workspace or linked package',
      'workspace or linked package',
      'git, file or URL dependency',
    ]);
    expect(skipped.map((item) => item.name)).toContain('from-git');
  });

  it('parses a v2 lockfile', () => {
    const { dependencies, skipped } = parseLockfile(fixture('lockfile-v2-basic.json'));

    const nameDirect = dependencies.map((dep) => [dep.name, dep.direct]);
    expect(nameDirect).toEqual([
      ['lodash', true],
      ['ms', false],
    ]);
    expect(skipped).toEqual([]);
  });

  it('rejects lockfile v1 with a regenerate message', () => {
    const err = errorFrom(() => parseLockfile(fixture('lockfile-v1.json')));

    expect(err.status).toBe(400);
    expect(err.code).toBe('INVALID_FILE');
    expect(err.message).toMatch(/lockfileVersion 1 is not supported/);
  });

  it('rejects a lockfile with no registry dependencies', () => {
    const err = errorFrom(() => parseLockfile(fixture('lockfile-no-dependencies.json')));

    expect(err.message).toMatch(/no registry dependencies/);
  });

  it.each([
    ['invalid JSON', '{ not json'],
    ['a JSON array', '[]'],
    ['a missing packages map', '{"lockfileVersion":3}'],
    ['an unsupported version', '{"lockfileVersion":4,"packages":{}}'],
  ])('rejects %s', (_label, text) => {
    const err = errorFrom(() => parseLockfile(asBuffer(text)));

    expect(err.status).toBe(400);
    expect(err.code).toBe('INVALID_FILE');
  });

  it('rejects an invalid package name and never creates a prototype-polluting record', () => {
    const proto = lockWith({ 'node_modules/__proto__': { version: '1.0.0' } });
    const err = errorFrom(() => parseLockfile(proto));

    expect(err.message).toMatch(/invalid package name/);
  });

  it('rejects an invalid exact version', () => {
    const badVersion = lockWith({ 'node_modules/left-pad': { version: 'one.two' } });
    const err = errorFrom(() => parseLockfile(badVersion));

    expect(err.message).toMatch(/invalid version for left-pad/);
  });

  it('rejects a malformed package entry', () => {
    const err = errorFrom(() => parseLockfile(lockWith({ 'node_modules/x': 'oops' })));

    expect(err.message).toMatch(/malformed package entry/);
  });
});

describe('parsePackageJson', () => {
  it('keeps the declared range, derives the minimum version and marks sections', () => {
    const { dependencies, skipped } = parsePackageJson(fixture('package-json-basic.json'));

    const byName = Object.fromEntries(dependencies.map((dep) => [dep.name, dep]));
    expect(byName.lodash).toMatchObject({
      version: '4.17.15',
      declaredRange: '^4.17.15',
      direct: true,
      dev: false,
      optional: false,
      path: null,
    });
    expect(byName['@scope/tool'].version).toBe('1.2.0');
    expect(byName['real-pkg']).toMatchObject({
      version: '2.0.0',
      declaredRange: 'npm:real-pkg@^2.0.0',
    });
    expect(byName.fsevents).toMatchObject({ optional: true, version: '2.3.2' });
    expect(byName.jest).toMatchObject({ dev: true, version: '29.0.0' });
    expect(byName.minimist.version).toBe('0.0.8');
    expect(dependencies.filter((dep) => dep.name === 'lodash')).toHaveLength(1);

    expect(skipped).toEqual([
      { name: 'latest-tag', spec: 'latest', reason: 'non-semver version specifier' },
      {
        name: 'git-dep',
        spec: 'git+https://github.com/example/git-dep.git',
        reason: 'git, file, URL or workspace dependency',
      },
      {
        name: 'file-dep',
        spec: 'file:../file-dep',
        reason: 'git, file, URL or workspace dependency',
      },
      { name: 'ws', spec: 'workspace:*', reason: 'git, file, URL or workspace dependency' },
    ]);
  });

  it('rejects a package.json with only git, file or URL dependencies', () => {
    const err = errorFrom(() => parsePackageJson(fixture('package-json-git-only.json')));

    expect(err.message).toMatch(/no registry dependencies/);
  });

  it('rejects a section that is not an object', () => {
    const err = errorFrom(() => parsePackageJson(asBuffer({ dependencies: ['lodash'] })));

    expect(err.message).toMatch(/dependencies must be an object/);
  });

  it('rejects a non-string version specifier', () => {
    const err = errorFrom(() => parsePackageJson(asBuffer({ dependencies: { lodash: 4 } })));

    expect(err.message).toMatch(/non-string version/);
  });

  it.each([
    ['__proto__', '{"dependencies":{"__proto__":"1.0.0"}}'],
    ['constructor', '{"dependencies":{"constructor":"1.0.0"}}'],
    ['prototype', '{"devDependencies":{"prototype":"1.0.0"}}'],
  ])('rejects the forbidden package name %s', (_label, text) => {
    const err = errorFrom(() => parsePackageJson(asBuffer(text)));

    expect(err.message).toMatch(/invalid package name/);
  });

  it('rejects an npm alias whose target name is invalid', () => {
    const aliasPayload = asBuffer({ dependencies: { alias: 'npm:__proto__@1.0.0' } });
    const err = errorFrom(() => parsePackageJson(aliasPayload));

    expect(err.message).toMatch(/invalid alias target/);
  });
});

describe('parseUploadFiles', () => {
  it('uses the lockfile as source and ignores package.json ranges when both are sent', () => {
    const result = parseUploadFiles({
      packageJson: fixture('package-json-basic.json'),
      packageLock: fixture('lockfile-v3-basic.json'),
    });

    expect(result.sourceType).toBe('lockfile');
    expect(result.approximate).toBe(false);
    expect(result.dependencies.every((dep) => dep.declaredRange === null)).toBe(true);
    expect(result.counts).toEqual({
      total: 9,
      direct: 4,
      transitive: 5,
      dev: 3,
      optional: 2,
      skipped: 4,
    });
  });

  it('marks package.json-only results as approximate', () => {
    const result = parseUploadFiles({ packageJson: fixture('package-json-basic.json') });

    expect(result).toMatchObject({ sourceType: 'package.json', approximate: true });
    expect(result.counts).toMatchObject({ total: 6, direct: 6, transitive: 0, skipped: 4 });
  });

  it('rejects when neither file is given', () => {
    const err = errorFrom(() => parseUploadFiles({}));

    expect(err.status).toBe(400);
    expect(err.message).toMatch(/upload package.json or package-lock.json/);
  });

  it('caps the dependency count', () => {
    const packages = {};
    for (let i = 0; i <= MAX_DEPENDENCIES; i += 1) {
      packages[`node_modules/pkg-${i}`] = { version: '1.0.0' };
    }

    const err = errorFrom(() => parseUploadFiles({ packageLock: lockWith(packages) }));

    expect(err.message).toMatch(/too many dependencies/);
  });

  it('parses the old vulnerable versions without judging them', () => {
    const result = parseUploadFiles({ packageLock: fixture('lockfile-v3-basic.json') });
    const versions = result.dependencies
      .filter((dep) => ['lodash', 'minimist'].includes(dep.name))
      .map((dep) => `${dep.name}@${dep.version}`);

    expect(versions.sort()).toEqual(['lodash@4.17.15', 'minimist@0.0.8']);
  });
});
