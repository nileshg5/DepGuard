import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Finding } from '../src/models/finding.model.js';
import { Scan } from '../src/models/scan.model.js';
import { Triage } from '../src/models/triage.model.js';
import {
  APP_CONFIG,
  clearCollections,
  HIGH_RATE_LIMITS,
  registerUser,
  startMongo,
  stopMongo,
} from './helpers.js';
import { advisoryFor, fakeExternal, packumentFor, testScanConfig } from './scan.fakes.js';

let mongod;
const external = { current: null, fake: null };

function useFake(spec = {}) {
  external.fake = fakeExternal(spec);
  external.current = external.fake.fetchImpl;
  return external.fake;
}

const delegate = (url, init) => external.current(url, init);

function makeApp() {
  return createApp({
    ...APP_CONFIG,
    rateLimits: {
      ...HIGH_RATE_LIMITS,
      scan: { windowMs: 60_000, limit: 10_000 },
    },
    scan: { fetchImpl: delegate, config: testScanConfig },
  });
}

let app;

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes(), Triage.syncIndexes()]);
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(async () => {
  await clearCollections();
  useFake({});
  app = makeApp();
});

afterEach(() => {
  expect(external.fake.unmocked).toEqual([]);
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function signUp(email = 'ada@example.com') {
  const res = await registerUser(app, { email });
  return { token: res.body.token, id: res.body.user.id };
}

async function createProject(token) {
  const res = await request(app).post('/api/projects').set(auth(token)).send({ name: 'Shop' });
  return res.body.project.id;
}

function lockfileWith(deps) {
  const packages = {
    '': {
      name: 'app',
      dependencies: Object.fromEntries(Object.entries(deps).map(([n, v]) => [n, `^${v}`])),
    },
  };
  for (const [name, version] of Object.entries(deps)) {
    packages[`node_modules/${name}`] = { version };
  }
  return Buffer.from(JSON.stringify({ name: 'app', lockfileVersion: 3, packages }));
}

async function uploadWith(token, projectId, deps) {
  const res = await request(app)
    .post(`/api/projects/${projectId}/uploads`)
    .set(auth(token))
    .attach('packageLock', lockfileWith(deps), 'package-lock.json');
  expect(res.status).toBe(201);
  return res.body.upload.id;
}

async function scanUpload(token, projectId, uploadId) {
  const res = await request(app)
    .post(`/api/projects/${projectId}/uploads/${uploadId}/scans`)
    .set(auth(token));
  expect(res.status).toBe(201);
  return res.body.scan.id;
}

const lodashVuln = {
  osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
  osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
  packuments: { lodash: packumentFor('4.17.15') },
};

// One user with a project and a scanned upload that has one vulnerable package (lodash).
async function setupScanned() {
  useFake(lodashVuln);
  const user = await signUp();
  const projectId = await createProject(user.token);
  const uploadId = await uploadWith(user.token, projectId, { lodash: '4.17.15' });
  const scanId = await scanUpload(user.token, projectId, uploadId);
  return { ...user, projectId, uploadId, scanId };
}

async function vulnerabilityIn(token, projectId, scanId) {
  const res = await request(app)
    .get(`/api/projects/${projectId}/scans/${scanId}/findings?type=vulnerability`)
    .set(auth(token));
  expect(res.status).toBe(200);
  return res.body.items[0];
}

const patchFinding = (token, projectId, scanId, findingId, body) =>
  request(app)
    .patch(`/api/projects/${projectId}/scans/${scanId}/findings/${findingId}`)
    .set(auth(token))
    .send(body);

describe('PATCH /api/projects/:projectId/scans/:scanId/findings/:findingId', () => {
  it('ignores a finding with a reason and records who and when', async () => {
    const { token, id: userId, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);

    const res = await patchFinding(token, projectId, scanId, finding.id, {
      status: 'ignored',
      reason: 'Only used in tests',
    });

    expect(res.status).toBe(200);
    expect(res.body.finding).toMatchObject({
      id: finding.id,
      status: 'ignored',
      reopened: false,
      escalated: null,
      triage: { status: 'ignored', reason: 'Only used in tests' },
    });
    const record = await Triage.findOne({ project: projectId, fingerprint: finding.fingerprint });
    expect(record.history).toHaveLength(1);
    expect(record.history[0]).toMatchObject({ status: 'ignored', reason: 'Only used in tests' });
    expect(String(record.history[0].by)).toBe(userId);
    expect(record.history[0].at).toBeInstanceOf(Date);
  });

  it('requires a reason to ignore', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    const res = await patchFinding(token, projectId, scanId, finding.id, { status: 'ignored' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('refuses a reason for any status other than ignored', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    const res = await patchFinding(token, projectId, scanId, finding.id, {
      status: 'fixed',
      reason: 'Upgraded',
    });
    expect(res.status).toBe(400);
  });

  it('rejects an unknown status and extra fields', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    expect(
      (await patchFinding(token, projectId, scanId, finding.id, { status: 'done' })).status,
    ).toBe(400);
    expect(
      (await patchFinding(token, projectId, scanId, finding.id, { status: 'open', extra: 1 }))
        .status,
    ).toBe(400);
  });

  it('keeps triage across a rescan of the same upload', async () => {
    const { token, projectId, uploadId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    await patchFinding(token, projectId, scanId, finding.id, {
      status: 'ignored',
      reason: 'Accepted risk',
    });

    const secondScanId = await scanUpload(token, projectId, uploadId);
    const again = await vulnerabilityIn(token, projectId, secondScanId);
    expect(again.fingerprint).toBe(finding.fingerprint);
    expect(again).toMatchObject({ status: 'ignored', reopened: false });
  });

  it('shows a fixed finding as reopened in a scan that started after the fix', async () => {
    const { token, projectId, uploadId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    await patchFinding(token, projectId, scanId, finding.id, { status: 'fixed' });

    const fixedHere = await vulnerabilityIn(token, projectId, scanId);
    expect(fixedHere).toMatchObject({ status: 'fixed', reopened: false });

    const secondScanId = await scanUpload(token, projectId, uploadId);
    const reopened = await vulnerabilityIn(token, projectId, secondScanId);
    expect(reopened).toMatchObject({ status: 'open', reopened: true });
  });

  it('flags an ignored finding whose severity has risen since the decision', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    await Finding.updateOne({ _id: finding.id }, { severity: 'medium' });
    await patchFinding(token, projectId, scanId, finding.id, {
      status: 'ignored',
      reason: 'Low impact here',
    });

    await Finding.updateOne({ _id: finding.id }, { severity: 'critical' });

    const after = await vulnerabilityIn(token, projectId, scanId);
    expect(after).toMatchObject({ status: 'ignored', escalated: 'severity-rose' });
  });

  it('flags an ignored finding that has since been marked malicious', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    await patchFinding(token, projectId, scanId, finding.id, {
      status: 'ignored',
      reason: 'Low impact here',
    });

    await Finding.updateOne({ _id: finding.id }, { malicious: true });

    const after = await vulnerabilityIn(token, projectId, scanId);
    expect(after).toMatchObject({ status: 'ignored', escalated: 'became-malicious' });
  });

  it('keeps only the last 20 history entries', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    for (let i = 0; i < 21; i += 1) {
      const res = await patchFinding(token, projectId, scanId, finding.id, {
        status: i % 2 === 0 ? 'fixed' : 'open',
      });
      expect(res.status).toBe(200);
    }
    const record = await Triage.findOne({ project: projectId, fingerprint: finding.fingerprint });
    expect(record.history).toHaveLength(20);
  });

  it('returns 404 for another user, without changing the finding', async () => {
    const { projectId, scanId, token: ownerToken } = await setupScanned();
    const finding = await vulnerabilityIn(ownerToken, projectId, scanId);
    const intruder = await signUp('grace@example.com');

    const res = await patchFinding(intruder.token, projectId, scanId, finding.id, {
      status: 'ignored',
      reason: 'Not mine to decide',
    });
    expect(res.status).toBe(404);
    expect(await Triage.countDocuments({})).toBe(0);
  });

  it('returns 404 for a finding that belongs to another scan', async () => {
    const { token, projectId, uploadId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    const secondScanId = await scanUpload(token, projectId, uploadId);
    const res = await patchFinding(token, projectId, secondScanId, finding.id, {
      status: 'fixed',
    });
    expect(res.status).toBe(404);
  });
});

describe('POST /api/projects/:projectId/findings/triage', () => {
  it('updates several findings at once', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const list = await request(app)
      .get(`/api/projects/${projectId}/scans/${scanId}/findings`)
      .set(auth(token));
    const ids = list.body.items.map((item) => item.id);
    expect(ids.length).toBeGreaterThan(0);

    const res = await request(app)
      .post(`/api/projects/${projectId}/findings/triage`)
      .set(auth(token))
      .send({ findingIds: ids, status: 'fixed' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ updated: ids.length });
  });

  it('changes nothing when any id is not one of this user findings', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    const foreign = new mongoose.Types.ObjectId().toString();

    const res = await request(app)
      .post(`/api/projects/${projectId}/findings/triage`)
      .set(auth(token))
      .send({ findingIds: [finding.id, foreign], status: 'fixed' });
    expect(res.status).toBe(404);
    expect(await Triage.countDocuments({})).toBe(0);
  });

  it('returns 404 to another user', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    const intruder = await signUp('grace@example.com');
    const res = await request(app)
      .post(`/api/projects/${projectId}/findings/triage`)
      .set(auth(intruder.token))
      .send({ findingIds: [finding.id], status: 'fixed' });
    expect(res.status).toBe(404);
  });

  it('validates the body: reason rules, duplicates and size', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    const post = (body) =>
      request(app).post(`/api/projects/${projectId}/findings/triage`).set(auth(token)).send(body);

    expect((await post({ findingIds: [finding.id], status: 'ignored' })).status).toBe(400);
    expect(
      (await post({ findingIds: [finding.id], status: 'fixed', reason: 'Upgraded' })).status,
    ).toBe(400);
    expect((await post({ findingIds: [finding.id, finding.id], status: 'fixed' })).status).toBe(
      400,
    );
    expect((await post({ findingIds: [], status: 'fixed' })).status).toBe(400);
    const tooMany = Array.from({ length: 101 }, () => new mongoose.Types.ObjectId().toString());
    expect((await post({ findingIds: tooMany, status: 'fixed' })).status).toBe(400);
  });

  it('filters the findings list by effective status', async () => {
    const { token, projectId, scanId } = await setupScanned();
    const finding = await vulnerabilityIn(token, projectId, scanId);
    await patchFinding(token, projectId, scanId, finding.id, {
      status: 'ignored',
      reason: 'Accepted risk',
    });

    const ignored = await request(app)
      .get(`/api/projects/${projectId}/scans/${scanId}/findings?status=ignored`)
      .set(auth(token));
    expect(ignored.body.total).toBe(1);

    const open = await request(app)
      .get(`/api/projects/${projectId}/scans/${scanId}/findings?status=open`)
      .set(auth(token));
    expect(open.body.items.map((item) => item.id)).not.toContain(finding.id);
  });
});
