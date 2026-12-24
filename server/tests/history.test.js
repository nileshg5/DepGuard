import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Finding } from '../src/models/finding.model.js';
import { Scan } from '../src/models/scan.model.js';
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

let app;

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes()]);
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(async () => {
  await clearCollections();
  useFake({});
  app = createApp({
    ...APP_CONFIG,
    rateLimits: { ...HIGH_RATE_LIMITS, scan: { windowMs: 60_000, limit: 10_000 } },
    scan: { fetchImpl: delegate, config: testScanConfig },
  });
});

afterEach(() => {
  expect(external.fake.unmocked).toEqual([]);
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function signUp(email = 'ada@example.com') {
  const res = await registerUser(app, { email });
  return { token: res.body.token, id: res.body.user.id };
}

async function createProject(token, name = 'Shop') {
  const res = await request(app).post('/api/projects').set(auth(token)).send({ name });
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
  return res.body.scan;
}

const history = (token, projectId, query = '') =>
  request(app).get(`/api/projects/${projectId}/history${query}`).set(auth(token));

// A project with a clean upload (ms) and a vulnerable upload (lodash), both scanned in order.
async function setupTwoScans() {
  useFake({
    osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
    osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
    packuments: { ms: packumentFor('2.1.3'), lodash: packumentFor('4.17.15') },
  });
  const user = await signUp();
  const projectId = await createProject(user.token);
  const clean = await uploadWith(user.token, projectId, { ms: '2.1.3' });
  const vulnerable = await uploadWith(user.token, projectId, { lodash: '4.17.15' });
  const first = await scanUpload(user.token, projectId, clean);
  const second = await scanUpload(user.token, projectId, vulnerable);
  return { ...user, projectId, uploadId: vulnerable, first, second };
}

describe('GET /api/projects/:projectId/history', () => {
  it('lists scans oldest first with the risk change from the scan before', async () => {
    const { token, projectId, first, second } = await setupTwoScans();

    const res = await history(token, projectId);

    expect(res.status).toBe(200);
    expect(res.body.items.map((item) => item.scanId)).toEqual([first.id, second.id]);
    expect(res.body.items[0]).toMatchObject({ riskScore: 0, riskDelta: null });
    expect(res.body.items[1]).toMatchObject({
      riskScore: second.riskScore,
      riskDelta: second.riskScore - 0,
      vulnerabilities: 1,
    });
  });

  it('gives no delta when the scan before it failed', async () => {
    const { token, projectId, uploadId, second } = await setupTwoScans();
    const owner = (await request(app).get('/api/auth/me').set(auth(token))).body.user.id;
    await Scan.create({
      owner,
      project: projectId,
      upload: uploadId,
      status: 'failed',
      approximate: false,
      startedAt: new Date(),
      finishedAt: new Date(),
      riskScore: 0,
      error: 'upstream down',
    });
    const latest = await scanUpload(token, projectId, uploadId);

    const res = await history(token, projectId);
    const byId = Object.fromEntries(res.body.items.map((item) => [item.scanId, item]));

    // The vulnerable scan still compares with the clean scan before it.
    expect(byId[second.id].riskDelta).toBe(second.riskScore);
    // The scan after the failed one has nothing comparable before it.
    expect(res.body.items.at(-1)).toMatchObject({ scanId: latest.id, riskDelta: null });
  });

  it('returns only the most recent scans when limit is given', async () => {
    const { token, projectId, second } = await setupTwoScans();
    const res = await history(token, projectId, '?limit=1');
    expect(res.body.items.map((item) => item.scanId)).toEqual([second.id]);
    expect(res.body.items[0].riskDelta).toBeNull();
  });

  it('returns an empty list for a project with no scans', async () => {
    const user = await signUp();
    const projectId = await createProject(user.token);
    const res = await history(user.token, projectId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [] });
  });

  it('rejects a limit outside 1 to 200', async () => {
    const { token, projectId } = await setupTwoScans();
    expect((await history(token, projectId, '?limit=0')).status).toBe(400);
    expect((await history(token, projectId, '?limit=201')).status).toBe(400);
  });

  it('returns 404 for another user', async () => {
    const { projectId } = await setupTwoScans();
    const intruder = await signUp('grace@example.com');
    const res = await history(intruder.token, projectId);
    expect(res.status).toBe(404);
  });

  it('does not list scans of another project', async () => {
    const { token } = await setupTwoScans();
    const other = await createProject(token, 'Warehouse');
    const res = await history(token, other);
    expect(res.body.items).toEqual([]);
  });
});
