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
let app;
const external = { fake: null };

beforeAll(async () => {
  mongod = await startMongo();
  await Promise.all([Scan.syncIndexes(), Finding.syncIndexes(), Triage.syncIndexes()]);
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(async () => {
  await clearCollections();
  external.fake = fakeExternal({
    osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
    osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
    packuments: { lodash: packumentFor('4.17.15') },
  });
  app = createApp({
    ...APP_CONFIG,
    rateLimits: { ...HIGH_RATE_LIMITS, scan: { windowMs: 60_000, limit: 10_000 } },
    scan: { fetchImpl: (url, init) => external.fake.fetchImpl(url, init), config: testScanConfig },
  });
});

afterEach(() => {
  expect(external.fake.unmocked).toEqual([]);
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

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

// A project with one scanned upload that has a vulnerable lodash, and an ignored finding.
async function setupIgnored() {
  const user = await registerUser(app, { email: 'ada@example.com' });
  const token = user.body.token;
  const projectId = (
    await request(app).post('/api/projects').set(auth(token)).send({ name: 'Shop' })
  ).body.project.id;
  const uploadId = (
    await request(app)
      .post(`/api/projects/${projectId}/uploads`)
      .set(auth(token))
      .attach('packageLock', lockfileWith({ lodash: '4.17.15' }), 'package-lock.json')
  ).body.upload.id;
  const scanId = (
    await request(app).post(`/api/projects/${projectId}/uploads/${uploadId}/scans`).set(auth(token))
  ).body.scan.id;
  const list = await request(app)
    .get(`/api/projects/${projectId}/scans/${scanId}/findings?type=vulnerability`)
    .set(auth(token));
  const finding = list.body.items[0];
  await request(app)
    .patch(`/api/projects/${projectId}/scans/${scanId}/findings/${finding.id}`)
    .set(auth(token))
    .send({ status: 'ignored', reason: 'Accepted risk' });
  return { token, projectId, uploadId, finding, user: user.body.user };
}

describe('triage lifecycle', () => {
  it('keeps triage when the upload is deleted', async () => {
    const { token, projectId, uploadId, finding } = await setupIgnored();

    const res = await request(app)
      .delete(`/api/projects/${projectId}/uploads/${uploadId}`)
      .set(auth(token));
    expect(res.status).toBe(204);

    expect(await Triage.countDocuments({ fingerprint: finding.fingerprint })).toBe(1);
  });

  it('removes triage when the project is deleted', async () => {
    const { token, projectId, finding } = await setupIgnored();

    const res = await request(app).delete(`/api/projects/${projectId}`).set(auth(token));
    expect(res.status).toBe(204);

    expect(await Triage.countDocuments({ project: projectId })).toBe(0);
    expect(await Triage.countDocuments({ fingerprint: finding.fingerprint })).toBe(0);
    expect(await Finding.countDocuments({ project: projectId })).toBe(0);
  });

  it('does not let one user delete triage that belongs to another', async () => {
    const { projectId, finding } = await setupIgnored();
    const intruder = await registerUser(app, { email: 'grace@example.com' });

    const res = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set(auth(intruder.body.token));

    expect(res.status).toBe(404);
    expect(await Triage.countDocuments({ fingerprint: finding.fingerprint })).toBe(1);
  });
});
