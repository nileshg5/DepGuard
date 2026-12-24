import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Finding } from '../src/models/finding.model.js';
import { Project } from '../src/models/project.model.js';
import { Scan } from '../src/models/scan.model.js';
import { Triage } from '../src/models/triage.model.js';
import { Upload } from '../src/models/upload.model.js';
import { runScan } from '../src/services/scan/scanner.js';
import { advisoryFor, fakeExternal, NOW, packumentFor, testScanConfig } from './scan.fakes.js';
import { clearCollections, startMongo, stopMongo } from './helpers.js';

let mongod;
let owner;
let project;

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes(), Triage.syncIndexes()]);
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(async () => {
  await clearCollections();
  owner = new mongoose.Types.ObjectId();
  project = await Project.create({ owner, name: 'Storefront' });
});

const triageFor = (fingerprint) => ({
  project: project.id,
  owner,
  fingerprint,
  packageName: 'lodash',
  kind: 'vulnerability',
  updatedBy: owner,
});

describe('Triage model', () => {
  it('defaults to open with an empty history', async () => {
    const triage = await Triage.create(triageFor('fp-1'));
    expect(triage.status).toBe('open');
    expect(triage.history).toEqual([]);
    expect(triage.fixedAt).toBeNull();
  });

  it('keeps one triage record per project and fingerprint', async () => {
    await Triage.create(triageFor('fp-1'));
    await expect(Triage.create(triageFor('fp-1'))).rejects.toMatchObject({ code: 11000 });
  });

  it('allows the same fingerprint in another project', async () => {
    await Triage.create(triageFor('fp-1'));
    const other = await Project.create({ owner, name: 'Other' });
    await expect(Triage.create({ ...triageFor('fp-1'), project: other.id })).resolves.toBeTruthy();
  });

  it('rejects an unknown status', async () => {
    await expect(Triage.create({ ...triageFor('fp-2'), status: 'done' })).rejects.toThrow();
  });
});

describe('stored scan fields', () => {
  it('defaults packageNames to an empty list for older scans', async () => {
    const scan = await Scan.create({
      project: project.id,
      owner,
      upload: new mongoose.Types.ObjectId(),
      status: 'completed',
      approximate: false,
      startedAt: new Date(),
    });
    expect(scan.packageNames).toEqual([]);
  });

  it('stores the checked package names and the affected ranges of a finding', async () => {
    const upload = await Upload.create({
      project: project.id,
      owner,
      sourceType: 'lockfile',
      approximate: false,
      dependencies: [
        { name: 'lodash', version: '4.17.15', direct: true, dev: false, optional: false },
        { name: 'ms', version: '2.1.3', direct: true, dev: false, optional: false },
      ],
      skipped: [],
      counts: { total: 2, direct: 2, transitive: 0, dev: 0, optional: 0, skipped: 0 },
    });
    const fake = fakeExternal({
      osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
      osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
      packuments: { lodash: packumentFor('4.17.15'), ms: packumentFor('2.1.3') },
    });
    const scan = await runScan({
      upload,
      projectId: project.id,
      ownerId: owner,
      options: { config: testScanConfig, fetchImpl: fake.fetchImpl, now: NOW },
    });
    expect(fake.unmocked).toEqual([]);
    expect([...scan.packageNames].sort()).toEqual(['lodash', 'ms']);

    const finding = await Finding.findOne({ scan: scan._id });
    expect(finding.affectedRanges.map((r) => ({ ...r.toObject() }))).toEqual([
      { introduced: '0.0.0', end: '4.17.21', endInclusive: false },
    ]);
  });

  it('keeps affectedRanges null when the ranges cannot be evaluated', async () => {
    const finding = await Finding.create({
      scan: new mongoose.Types.ObjectId(),
      project: project.id,
      owner,
      upload: new mongoose.Types.ObjectId(),
      fingerprint: 'fp-null',
      kind: 'vulnerability',
      packageName: 'x',
      direct: true,
      dev: false,
      score: 25,
      approximate: false,
    });
    expect(finding.affectedRanges).toBeNull();
  });
});
