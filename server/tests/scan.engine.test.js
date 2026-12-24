import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Finding } from '../src/models/finding.model.js';
import { Project } from '../src/models/project.model.js';
import { Scan } from '../src/models/scan.model.js';
import { Upload } from '../src/models/upload.model.js';
import { deleteProject } from '../src/services/project.service.js';
import { runScan } from '../src/services/scan/scanner.js';
import { deleteUpload } from '../src/services/upload.service.js';
import {
  advisoryFor,
  DAY_MS,
  fakeExternal,
  NOW,
  packumentFor,
  testScanConfig,
} from './scan.fakes.js';
import { clearCollections, startMongo, stopMongo } from './helpers.js';

let mongod;
let owner;
let project;

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes()]);
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(async () => {
  await clearCollections();
  owner = new mongoose.Types.ObjectId();
  project = await Project.create({ owner, name: 'Storefront' });
});

const dep = (name, version, { direct = true, dev = false } = {}) => ({
  name,
  version,
  declaredRange: null,
  direct,
  dev,
  optional: false,
  location: `node_modules/${name}`,
});

async function scanWith(dependencies, spec = {}, { approximate = false, config } = {}) {
  const upload = await Upload.create({
    project: project.id,
    owner,
    sourceType: approximate ? 'package.json' : 'lockfile',
    approximate,
    dependencies,
    skipped: [],
    counts: {
      total: dependencies.length,
      direct: dependencies.filter((d) => d.direct).length,
      transitive: dependencies.filter((d) => !d.direct).length,
      dev: dependencies.filter((d) => d.dev).length,
      optional: 0,
      skipped: 0,
    },
  });
  const fake = fakeExternal(spec);
  const scan = await runScan({
    upload,
    projectId: project.id,
    ownerId: owner,
    options: { config: config ?? testScanConfig, fetchImpl: fake.fetchImpl, now: NOW },
  });
  expect(fake.unmocked).toEqual([]);
  const findings = await Finding.find({ scan: scan._id }).sort({ _id: 1 });
  return { scan, upload, findings, fake };
}

const coverageOf = (scan, check) => scan.coverage.find((item) => item.check === check);

// Mongoose sub-documents do not compare with toEqual; compare plain fields instead.
const notCheckedOf = (scan, check) =>
  coverageOf(scan, check).notChecked.map(({ name, version, reason }) => ({
    name,
    version,
    reason,
  }));

describe('runScan status and findings', () => {
  it('reports a vulnerable package with severity, fixed version and risk score', async () => {
    const { scan, findings } = await scanWith([dep('lodash', '4.17.15')], {
      osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
      osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
      packuments: { lodash: packumentFor('4.17.15') },
    });
    expect(scan.status).toBe('completed');
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      kind: 'vulnerability',
      packageName: 'lodash',
      osvId: 'GHSA-lod1',
      severity: 'critical',
      severitySource: 'cvss3',
      fixedVersions: ['4.17.21'],
      versions: ['4.17.15'],
      direct: true,
      dev: false,
      score: 40,
    });
    expect(scan.riskScore).toBe(40);
    expect(scan.counts).toMatchObject({
      packages: 1,
      direct: 1,
      vulnerablePackages: 1,
      vulnerabilities: 1,
      signals: 0,
      findings: 1,
    });
    expect(scan.counts.bySeverity.critical).toBe(1);
  });

  it('completes with no findings for a clean package', async () => {
    const { scan, findings } = await scanWith([dep('ms', '2.1.3')], {
      packuments: { ms: packumentFor('2.1.3') },
    });
    expect(scan.status).toBe('completed');
    expect(findings).toHaveLength(0);
    expect(scan.riskScore).toBe(0);
    expect(coverageOf(scan, 'osv').status).toBe('ok');
    expect(coverageOf(scan, 'npm-registry').notChecked).toEqual([]);
  });

  it('stores a deprecated direct dependency as a signal', async () => {
    const { scan, findings } = await scanWith([dep('old-pkg', '1.0.0')], {
      packuments: { 'old-pkg': packumentFor('1.0.0', { deprecated: 'use new-pkg' }) },
    });
    expect(scan.status).toBe('completed');
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ kind: 'signal', signalKind: 'deprecated', score: 15 });
    expect(scan.counts).toMatchObject({ vulnerabilities: 0, signals: 1 });
  });

  it('halves the score of a vulnerable dev-only transitive dependency', async () => {
    const { findings } = await scanWith([dep('debugtool', '1.0.0', { direct: false, dev: true })], {
      osvVulns: { 'debugtool@1.0.0': ['GHSA-dev1'] },
      osvRecords: { 'GHSA-dev1': advisoryFor('GHSA-dev1', { name: 'debugtool' }) },
    });
    expect(findings[0].score).toBe(10);
  });

  it('ignores a withdrawn advisory without marking the scan partial', async () => {
    const { scan, findings } = await scanWith([dep('lodash', '4.17.15')], {
      osvVulns: { 'lodash@4.17.15': ['GHSA-gone'] },
      osvRecords: {
        'GHSA-gone': advisoryFor('GHSA-gone', { withdrawn: '2025-01-01T00:00:00Z' }),
      },
      packuments: { lodash: packumentFor('4.17.15') },
    });
    expect(findings).toHaveLength(0);
    expect(scan.status).toBe('completed');
  });

  it('records an unknown private package as a signal and a gap, not as a failure', async () => {
    const { scan, findings } = await scanWith([dep('@acme/private', '1.0.0')], {
      packuments: {},
      downloads: { '@acme/private': null },
    });
    expect(findings.map((f) => f.signalKind)).toEqual(['unknown-package']);
    expect(scan.status).toBe('partial');
    expect(coverageOf(scan, 'npm-registry').status).toBe('ok');
    expect(notCheckedOf(scan, 'npm-downloads')).toEqual([
      { name: '@acme/private', version: '1.0.0', reason: 'no public download data' },
    ]);
  });

  it('checks scoped packages with the encoded registry name', async () => {
    const { scan, findings, fake } = await scanWith([dep('@scope/tool', '1.0.0')], {
      packuments: {
        '@scope/tool': packumentFor('1.0.0', {
          time: { '1.0.0': new Date(NOW - DAY_MS * 2).toISOString() },
        }),
      },
    });
    const registryCall = fake.fetchImpl.mock.calls.find(([url]) => url.includes('registry.npmjs'));
    expect(registryCall[0]).toBe('https://registry.npmjs.org/@scope%2ftool');
    expect(findings.map((f) => f.signalKind)).toEqual(['new-release']);
    expect(scan.status).toBe('completed');
  });
});

describe('runScan partial and failed', () => {
  it('is partial when the OSV batch fails but npm answers', async () => {
    const { scan, findings } = await scanWith([dep('lodash', '4.17.15'), dep('old-pkg', '1.0.0')], {
      osvBatchStatus: 500,
      packuments: {
        lodash: packumentFor('4.17.15'),
        'old-pkg': packumentFor('1.0.0', { deprecated: 'old' }),
      },
    });
    expect(scan.status).toBe('partial');
    expect(coverageOf(scan, 'osv').status).toBe('failed');
    expect(notCheckedOf(scan, 'osv')).toEqual([
      { name: 'lodash', version: '4.17.15', reason: 'osv:http' },
      { name: 'old-pkg', version: '1.0.0', reason: 'osv:http' },
    ]);
    expect(findings.map((f) => f.signalKind)).toEqual(['deprecated']);
  });

  it('is partial when npm fails but OSV answers', async () => {
    const { scan, findings } = await scanWith([dep('lodash', '4.17.15')], {
      osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
      osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
      registryDown: true,
      downloadsDown: true,
    });
    expect(scan.status).toBe('partial');
    expect(coverageOf(scan, 'osv').status).toBe('ok');
    expect(coverageOf(scan, 'npm-registry').status).toBe('failed');
    expect(coverageOf(scan, 'npm-downloads').status).toBe('failed');
    expect(coverageOf(scan, 'npm-registry').notChecked[0].reason).toBe('registry:network');
    expect(findings).toHaveLength(1);
  });

  it('is failed when neither OSV nor npm produce an answer', async () => {
    const { scan, findings } = await scanWith([dep('lodash', '4.17.15')], {
      osvBatchStatus: 503,
      registryDown: true,
      downloadsDown: true,
    });
    expect(scan.status).toBe('failed');
    expect(scan.riskScore).toBe(0);
    expect(findings).toHaveLength(0);
  });

  it('marks direct dependencies beyond the lookup cap as not checked', async () => {
    const capped = { ...testScanConfig, npm: { ...testScanConfig.npm, maxLookups: 1 } };
    const { scan } = await scanWith(
      [dep('ms', '2.1.3'), dep('debug', '4.3.4')],
      { packuments: { ms: packumentFor('2.1.3'), debug: packumentFor('4.3.4') } },
      { config: capped },
    );
    expect(scan.status).toBe('partial');
    expect(notCheckedOf(scan, 'npm-registry')).toEqual([
      { name: 'debug', version: '4.3.4', reason: 'lookup limit reached' },
    ]);
  });
});

describe('runScan fingerprints and merging', () => {
  it('keeps the same fingerprint for the same advisory after the package is upgraded', async () => {
    const spec = {
      osvVulns: {
        'lodash@4.17.15': ['GHSA-lod1'],
        'lodash@4.17.16': ['GHSA-lod1'],
      },
      osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
      packuments: { lodash: packumentFor('4.17.15') },
    };
    const first = await scanWith([dep('lodash', '4.17.15')], spec);
    const second = await scanWith([dep('lodash', '4.17.16')], spec);
    expect(first.findings[0].fingerprint).toBe(second.findings[0].fingerprint);
    expect(first.scan._id.equals(second.scan._id)).toBe(false);
  });

  it('merges one advisory found at two installed versions into one finding', async () => {
    const { scan, findings } = await scanWith(
      [dep('lodash', '4.17.15'), dep('lodash', '4.17.16', { direct: false })],
      {
        osvVulns: {
          'lodash@4.17.15': ['GHSA-lod1'],
          'lodash@4.17.16': ['GHSA-lod1'],
        },
        osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
        packuments: { lodash: packumentFor('4.17.15') },
      },
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].versions).toEqual(['4.17.15', '4.17.16']);
    expect(findings[0].direct).toBe(true);
    expect(scan.counts.vulnerabilities).toBe(1);
  });
});

describe('runScan with a malicious package (MAL- advisory)', () => {
  const maliciousSpec = (name) => ({
    osvVulns: { [`${name}@1.0.0`]: ['MAL-2025-181'] },
    osvRecords: {
      'MAL-2025-181': {
        id: 'MAL-2025-181',
        summary: 'Malicious code',
        affected: [
          {
            package: { ecosystem: 'npm', name },
            ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }] }],
          },
        ],
      },
    },
    packuments: { [name]: packumentFor('1.0.0') },
  });

  it('ranks a dev-only transitive malicious package as critical, not as unknown', async () => {
    const { scan, findings } = await scanWith(
      [dep('devopt', '1.0.0', { direct: false, dev: true }), dep('ms', '2.1.3')],
      {
        ...maliciousSpec('devopt'),
        packuments: { ...maliciousSpec('devopt').packuments, ms: packumentFor('2.1.3') },
      },
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      osvId: 'MAL-2025-181',
      malicious: true,
      severity: 'critical',
      severitySource: 'malicious',
      fixedVersions: [],
      direct: false,
      dev: true,
      score: 40,
    });
    expect(scan.riskScore).toBe(40);
  });

  it('keeps the full score for a direct malicious dev dependency', async () => {
    const { findings } = await scanWith(
      [dep('devopt', '1.0.0', { direct: true, dev: true })],
      maliciousSpec('devopt'),
    );
    expect(findings[0]).toMatchObject({ malicious: true, direct: true, dev: true, score: 40 });
  });
});

describe('deleting an upload or a project removes its scans and findings', () => {
  it('deletes the scans and findings of an upload', async () => {
    const { upload } = await scanWith([dep('lodash', '4.17.15')], {
      osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
      osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
      packuments: { lodash: packumentFor('4.17.15') },
    });
    await deleteUpload(owner, project.id, upload.id);
    expect(await Scan.countDocuments({ upload: upload.id })).toBe(0);
    expect(await Finding.countDocuments({ upload: upload.id })).toBe(0);
  });

  it('deletes the scans and findings of a project', async () => {
    await scanWith([dep('lodash', '4.17.15')], {
      osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
      osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
      packuments: { lodash: packumentFor('4.17.15') },
    });
    await deleteProject(owner, project.id);
    expect(await Scan.countDocuments({ project: project.id })).toBe(0);
    expect(await Finding.countDocuments({ project: project.id })).toBe(0);
  });
});
