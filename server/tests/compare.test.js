import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Finding } from '../src/models/finding.model.js';
import { Project } from '../src/models/project.model.js';
import { Scan } from '../src/models/scan.model.js';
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

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes()]);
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
});

const auth = (value) => ({ Authorization: `Bearer ${value}` });

// A full-coverage scan unless overridden. packageNames is the set of packages it looked at.
async function makeScan({
  status = 'completed',
  packageNames = ['lodash'],
  notChecked = {},
  riskScore = 0,
} = {}) {
  const coverage = ['osv', 'npm-registry', 'npm-downloads'].map((check) => ({
    check,
    status: notChecked[check]?.length ? 'failed' : 'ok',
    notChecked: (notChecked[check] ?? []).map((name) => ({ name, version: '1.0.0', reason: 'x' })),
  }));
  return Scan.create({
    owner,
    project: project.id,
    upload: new mongoose.Types.ObjectId(),
    status,
    approximate: false,
    startedAt: new Date(),
    finishedAt: new Date(),
    riskScore,
    packageNames,
    coverage,
  });
}

async function makeFinding(scan, overrides = {}) {
  const packageName = overrides.packageName ?? 'lodash';
  const key = overrides.key ?? 'GHSA-one';
  return Finding.create({
    scan: scan.id,
    project: project.id,
    owner,
    upload: scan.upload,
    fingerprint: `fp-${packageName}-${key}`,
    kind: overrides.kind ?? 'vulnerability',
    signalKind: overrides.signalKind ?? null,
    ecosystem: 'npm',
    packageName,
    versions: ['4.17.15'],
    direct: true,
    dev: false,
    osvId: overrides.kind === 'signal' ? null : key,
    severity: overrides.severity ?? 'high',
    severitySource: 'cvss3',
    malicious: overrides.malicious ?? false,
    score: 10,
    approximate: false,
  });
}

const compare = (base, head, who = token) =>
  request(app)
    .get(`/api/projects/${project.id}/compare?base=${base.id}&head=${head.id}`)
    .set(auth(who));

const bucketNames = (body, category) => body.categories[category].items.map((i) => i.fingerprint);

describe('GET /api/projects/:projectId/compare', () => {
  it('sorts findings into new, resolved, severity changed and unchanged', async () => {
    const base = await makeScan({ packageNames: ['lodash', 'qs'], riskScore: 30 });
    const head = await makeScan({ packageNames: ['lodash', 'qs'], riskScore: 40 });
    await makeFinding(base, { key: 'GHSA-gone', packageName: 'qs' }); // resolved
    await makeFinding(base, { key: 'GHSA-same', severity: 'high' }); // unchanged
    await makeFinding(base, { key: 'GHSA-up', severity: 'high' }); // severity changed
    await makeFinding(head, { key: 'GHSA-same', severity: 'high' });
    await makeFinding(head, { key: 'GHSA-up', severity: 'critical' });
    await makeFinding(head, { key: 'GHSA-fresh', severity: 'medium' }); // new

    const res = await compare(base, head);

    expect(res.status).toBe(200);
    expect(res.body.riskDelta).toBe(10);
    expect(bucketNames(res.body, 'resolved')).toEqual(['fp-qs-GHSA-gone']);
    expect(bucketNames(res.body, 'unchanged')).toEqual(['fp-lodash-GHSA-same']);
    expect(bucketNames(res.body, 'severityChanged')).toEqual(['fp-lodash-GHSA-up']);
    expect(res.body.categories.severityChanged.items[0]).toMatchObject({
      fromSeverity: 'high',
      toSeverity: 'critical',
    });
    expect(bucketNames(res.body, 'new')).toEqual(['fp-lodash-GHSA-fresh']);
    expect(res.body.categories.notChecked.count).toBe(0);
  });

  it('puts a head finding in not checked when base never looked at the package', async () => {
    const base = await makeScan({ packageNames: ['ms'] });
    const head = await makeScan({ packageNames: ['lodash'] });
    await makeFinding(head, { key: 'GHSA-new' });

    const res = await compare(base, head);

    expect(res.body.categories.new.count).toBe(0);
    expect(res.body.categories.notChecked.items).toEqual([
      expect.objectContaining({
        fingerprint: 'fp-lodash-GHSA-new',
        reason: 'base-not-checked',
      }),
    ]);
  });

  it('puts a head finding in not checked when the base scan failed', async () => {
    const base = await makeScan({ status: 'failed', packageNames: ['lodash'] });
    const head = await makeScan({ packageNames: ['lodash'] });
    await makeFinding(head, { key: 'GHSA-seen-late' });

    const res = await compare(base, head);

    expect(res.body.categories.new.count).toBe(0);
    expect(bucketNames(res.body, 'notChecked')).toEqual(['fp-lodash-GHSA-seen-late']);
  });

  it('puts a head finding in not checked when the base advisory lookup for the package timed out', async () => {
    const base = await makeScan({
      packageNames: ['lodash'],
      notChecked: { osv: ['lodash'] },
    });
    const head = await makeScan({ packageNames: ['lodash'] });
    await makeFinding(head, { key: 'GHSA-behind-timeout' });

    const res = await compare(base, head);

    expect(res.body.categories.new.count).toBe(0);
    expect(bucketNames(res.body, 'notChecked')).toEqual(['fp-lodash-GHSA-behind-timeout']);
  });

  it('keeps a head finding as new when base checked the package for that source', async () => {
    const base = await makeScan({ packageNames: ['lodash'] });
    const head = await makeScan({ packageNames: ['lodash'] });
    await makeFinding(head, { key: 'GHSA-really-new' });

    const res = await compare(base, head);

    expect(bucketNames(res.body, 'new')).toEqual(['fp-lodash-GHSA-really-new']);
    expect(res.body.categories.notChecked.count).toBe(0);
  });

  it('does not call a finding resolved when head did not check its package', async () => {
    const base = await makeScan({ packageNames: ['lodash'] });
    const head = await makeScan({
      packageNames: ['lodash'],
      notChecked: { osv: ['lodash'] },
    });
    await makeFinding(base, { key: 'GHSA-unknown' });

    const res = await compare(base, head);

    expect(res.body.categories.resolved.count).toBe(0);
    expect(bucketNames(res.body, 'notChecked')).toEqual(['fp-lodash-GHSA-unknown']);
  });

  it('does not call a finding resolved when head failed', async () => {
    const base = await makeScan({ packageNames: ['lodash'] });
    const head = await makeScan({ status: 'failed', packageNames: ['lodash'] });
    await makeFinding(base, { key: 'GHSA-unknown' });

    const res = await compare(base, head);

    expect(res.body.categories.resolved.count).toBe(0);
    expect(res.body.categories.notChecked.count).toBe(1);
    expect(res.body.riskDelta).toBeNull();
  });

  it('treats a signal as resolved only when the npm check for it ran in head', async () => {
    const base = await makeScan({ packageNames: ['lodash'] });
    const head = await makeScan({
      packageNames: ['lodash'],
      notChecked: { 'npm-downloads': ['lodash'] },
    });
    await makeFinding(base, {
      kind: 'signal',
      signalKind: 'low-downloads',
      key: 'low-downloads',
      severity: null,
    });

    const res = await compare(base, head);

    expect(res.body.categories.resolved.count).toBe(0);
    expect(res.body.categories.notChecked.count).toBe(1);
  });

  it('caps each list at 200 and reports the true count', async () => {
    const base = await makeScan({ packageNames: ['lodash'] });
    const head = await makeScan({ packageNames: ['lodash'] });
    await Finding.insertMany(
      Array.from({ length: 201 }, (_, i) => ({
        scan: head.id,
        project: project.id,
        owner,
        upload: head.upload,
        fingerprint: `fp-many-${i}`,
        kind: 'vulnerability',
        ecosystem: 'npm',
        packageName: 'lodash',
        versions: ['1.0.0'],
        direct: true,
        dev: false,
        osvId: `GHSA-many-${i}`,
        severity: 'low',
        severitySource: 'cvss3',
        score: 1,
        approximate: false,
      })),
    );

    const res = await compare(base, head);

    expect(res.body.categories.new.count).toBe(201);
    expect(res.body.categories.new.items).toHaveLength(200);
    expect(res.body.categories.new.truncated).toBe(true);
  });

  it('returns 404 when a scan id does not belong to the project', async () => {
    const base = await makeScan();
    const res = await request(app)
      .get(
        `/api/projects/${project.id}/compare?base=${base.id}&head=${new mongoose.Types.ObjectId()}`,
      )
      .set(auth(token));
    expect(res.status).toBe(404);
  });

  it('returns 404 to another user', async () => {
    const base = await makeScan();
    const head = await makeScan();
    const intruder = await registerUser(app, { email: 'grace@example.com' });
    const res = await compare(base, head, intruder.body.token);
    expect(res.status).toBe(404);
  });

  it('rejects a missing scan id', async () => {
    const base = await makeScan();
    const res = await request(app)
      .get(`/api/projects/${project.id}/compare?base=${base.id}`)
      .set(auth(token));
    expect(res.status).toBe(400);
  });
});
