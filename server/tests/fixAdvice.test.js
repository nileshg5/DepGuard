import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Finding } from '../src/models/finding.model.js';
import { Project } from '../src/models/project.model.js';
import { Scan } from '../src/models/scan.model.js';
import { Upload } from '../src/models/upload.model.js';
import {
  APP_CONFIG,
  clearCollections,
  HIGH_RATE_LIMITS,
  registerUser,
  startMongo,
  stopMongo,
} from './helpers.js';
import { testScanConfig } from './scan.fakes.js';

let mongod;
let app;
let owner;
let token;
let project;
let upload;

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes(), Upload.syncIndexes()]);
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(async () => {
  await clearCollections();
  app = createApp({
    ...APP_CONFIG,
    rateLimits: { ...HIGH_RATE_LIMITS, scan: { windowMs: 60_000, limit: 10_000 } },
    scan: { fetchImpl: () => Promise.reject(new Error('no network')), config: testScanConfig },
  });
  const user = await registerUser(app, { email: 'ada@example.com' });
  token = user.body.token;
  owner = new mongoose.Types.ObjectId(user.body.user.id);
  project = await Project.create({ owner, name: 'Shop' });
  upload = await Upload.create({
    project: project.id,
    owner,
    sourceType: 'lockfile',
    approximate: false,
    dependencies: [
      {
        name: 'minimist',
        version: '1.2.5',
        direct: false,
        dev: false,
        optional: false,
        location: 'node_modules/mkdirp/node_modules/minimist',
      },
      {
        name: 'left-pad',
        version: '1.0.0',
        direct: true,
        dev: false,
        optional: false,
        location: 'node_modules/left-pad',
      },
    ],
    counts: { total: 2, direct: 1, transitive: 1, dev: 0, optional: 0, skipped: 0 },
  });
});

const auth = (value) => ({ Authorization: `Bearer ${value}` });

async function seedScan({ affectedRanges }) {
  const scan = await Scan.create({
    owner,
    project: project.id,
    upload: upload.id,
    status: 'completed',
    approximate: false,
    startedAt: new Date(),
    finishedAt: new Date(),
    riskScore: 40,
    packageNames: ['minimist', 'left-pad'],
    coverage: [],
  });
  await Finding.create({
    scan: scan.id,
    project: project.id,
    owner,
    upload: upload.id,
    fingerprint: 'fp-minimist',
    kind: 'vulnerability',
    ecosystem: 'npm',
    packageName: 'minimist',
    versions: ['1.2.5'],
    direct: false,
    dev: false,
    osvId: 'GHSA-minimist',
    severity: 'high',
    severitySource: 'cvss3',
    fixedVersions: ['1.2.6'],
    affectedRanges,
    score: 20,
    approximate: false,
  });
  return scan;
}

const adviceFor = (scanId, who = token) =>
  request(app).get(`/api/projects/${project.id}/scans/${scanId}/fix-advice`).set(auth(who));

describe('GET /api/projects/:projectId/scans/:scanId/fix-advice', () => {
  it('returns the disclaimer and an override with the parent taken from the upload', async () => {
    const scan = await seedScan({
      affectedRanges: [{ introduced: '0.0.0', end: '1.2.6', endInclusive: false }],
    });

    const res = await adviceFor(scan.id);

    expect(res.status).toBe(200);
    expect(res.body.disclaimer).toBe(
      'Based on known advisories only. A suggested version is not guaranteed safe.',
    );
    expect(res.body.items).toEqual([
      expect.objectContaining({
        packageName: 'minimist',
        action: 'upgrade',
        dependency: 'transitive',
        parent: 'mkdirp',
        suggestedVersion: '1.2.6',
        command: null,
        override: { name: 'minimist', version: '1.2.6', needsTesting: true },
        advisories: ['GHSA-minimist'],
      }),
    ]);
  });

  it('says why no version is suggested when the ranges are unknown', async () => {
    const scan = await seedScan({ affectedRanges: null });
    const res = await adviceFor(scan.id);
    expect(res.body.items[0]).toMatchObject({
      action: 'none',
      suggestedVersion: null,
      reason: 'unverifiable-ranges',
    });
  });

  it('gives no version when the scan could not read an advisory for the package', async () => {
    const scan = await seedScan({
      affectedRanges: [{ introduced: '0.0.0', end: '1.2.6', endInclusive: false }],
    });
    await Scan.updateOne(
      { _id: scan.id },
      {
        coverage: [
          {
            check: 'osv',
            status: 'partial',
            notChecked: [{ name: 'minimist', version: '1.2.5', reason: 'osv-detail:timeout' }],
          },
        ],
      },
    );

    const res = await adviceFor(scan.id);

    expect(res.body.items[0]).toMatchObject({
      packageName: 'minimist',
      action: 'none',
      suggestedVersion: null,
      command: null,
      override: null,
      incomplete: true,
      reason: 'advisories-not-read',
    });
  });

  it('returns 404 to another user', async () => {
    const scan = await seedScan({
      affectedRanges: [{ introduced: '0.0.0', end: '1.2.6', endInclusive: false }],
    });
    const intruder = await registerUser(app, { email: 'grace@example.com' });
    const res = await adviceFor(scan.id, intruder.body.token);
    expect(res.status).toBe(404);
  });
});
