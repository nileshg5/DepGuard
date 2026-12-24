import mongoose from 'mongoose';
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
import {
  advisoryFor,
  fakeExternal,
  OSV_BATCH,
  packumentFor,
  testScanConfig,
} from './scan.fakes.js';

let mongod;
const external = { current: null, fake: null };

// Every external request goes through `external`, so each test can swap in its own spec.
function useFake(spec = {}) {
  external.fake = fakeExternal(spec);
  external.current = external.fake.fetchImpl;
  return external.fake;
}

const delegate = (url, init) => external.current(url, init);

function makeApp({
  config = testScanConfig,
  scanLimit = { windowMs: 60_000, limit: 10_000 },
} = {}) {
  return createApp({
    ...APP_CONFIG,
    rateLimits: { ...HIGH_RATE_LIMITS, scan: scanLimit },
    scan: { fetchImpl: delegate, config },
  });
}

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
  app = makeApp();
});

afterEach(() => {
  expect(external.fake.unmocked).toEqual([]);
});

async function signUp(email = 'ada@example.com') {
  const res = await registerUser(app, { email });
  return { token: res.body.token, id: res.body.user.id };
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function createProject(token, name = 'Storefront') {
  const res = await request(app).post('/api/projects').set(auth(token)).send({ name });
  return res.body.project.id;
}

// A minimal v3 lockfile whose root declares every given dependency as direct.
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
  return request(app).post(`/api/projects/${projectId}/uploads/${uploadId}/scans`).set(auth(token));
}

// One user, one project, one upload with the given dependencies.
async function setupUpload(deps, spec = {}) {
  useFake(spec);
  const user = await signUp();
  const projectId = await createProject(user.token);
  const uploadId = await uploadWith(user.token, projectId, deps);
  return { ...user, projectId, uploadId };
}

const lodashVuln = {
  osvVulns: { 'lodash@4.17.15': ['GHSA-lod1'] },
  osvRecords: { 'GHSA-lod1': advisoryFor('GHSA-lod1') },
  packuments: { lodash: packumentFor('4.17.15') },
};

describe('POST /api/projects/:projectId/uploads/:uploadId/scans', () => {
  it('scans a vulnerable upload and returns the summary with 201', async () => {
    const { token, projectId, uploadId } = await setupUpload({ lodash: '4.17.15' }, lodashVuln);
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.status).toBe(201);
    expect(res.body.scan).toMatchObject({
      projectId,
      uploadId,
      status: 'completed',
      riskScore: 40,
      counts: { packages: 1, vulnerabilities: 1 },
    });
    expect(res.body.scan.coverage.map((c) => [c.check, c.status])).toEqual([
      ['osv', 'ok'],
      ['npm-registry', 'ok'],
      ['npm-downloads', 'ok'],
    ]);
  });

  it('returns a clean scan with no findings', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { ms: '2.1.3' },
      { packuments: { ms: packumentFor('2.1.3') } },
    );
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.status).toBe(201);
    expect(res.body.scan).toMatchObject({ status: 'completed', riskScore: 0 });

    const findings = await request(app)
      .get(`/api/projects/${projectId}/scans/${res.body.scan.id}/findings`)
      .set(auth(token));
    expect(findings.body).toMatchObject({ items: [], total: 0 });
  });

  it('marks the scan partial when OSV returns 429', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15' },
      { osvBatchStatus: 429, packuments: { lodash: packumentFor('4.17.15') } },
    );
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.status).toBe(201);
    expect(res.body.scan.status).toBe('partial');
    const osv = res.body.scan.coverage.find((c) => c.check === 'osv');
    expect(osv.status).toBe('failed');
    expect(osv.notChecked).toEqual([{ name: 'lodash', version: '4.17.15', reason: 'osv:http' }]);
  });

  it('marks the scan partial when OSV returns a malformed response', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15' },
      { osvBatchBody: { results: 'nope' }, packuments: { lodash: packumentFor('4.17.15') } },
    );
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.body.scan.status).toBe('partial');
    expect(res.body.scan.coverage.find((c) => c.check === 'osv').status).toBe('failed');
  });

  it('marks the scan partial when npm is unreachable but OSV answers', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15' },
      { ...lodashVuln, registryDown: true, downloadsDown: true },
    );
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.body.scan.status).toBe('partial');
    expect(res.body.scan.coverage.find((c) => c.check === 'osv').status).toBe('ok');
    expect(res.body.scan.counts.vulnerabilities).toBe(1);
  });

  it('reports a failed scan, not a clean one, when no source answers', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15' },
      { osvBatchStatus: 503, registryDown: true, downloadsDown: true },
    );
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.status).toBe(201);
    expect(res.body.scan).toMatchObject({ status: 'failed', riskScore: 0 });
  });

  it('times out a slow OSV request and reports the scan as partial', async () => {
    // The OSV batch never answers; only the request timeout (30 ms) ends it.
    const hang = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason));
      });
    useFake({ packuments: { ms: packumentFor('2.1.3') } });
    const slowApp = createApp({
      ...APP_CONFIG,
      rateLimits: { ...HIGH_RATE_LIMITS, scan: { windowMs: 60_000, limit: 10_000 } },
      scan: {
        config: { ...testScanConfig, http: { ...testScanConfig.http, timeoutMs: 30 } },
        fetchImpl: (url, init) => (url === OSV_BATCH ? hang(url, init) : delegate(url, init)),
      },
    });

    const user = await signUp();
    const projectId = await createProject(user.token);
    const uploadId = await uploadWith(user.token, projectId, { ms: '2.1.3' });
    const res = await request(slowApp)
      .post(`/api/projects/${projectId}/uploads/${uploadId}/scans`)
      .set(auth(user.token));
    expect(res.status).toBe(201);
    expect(res.body.scan.status).toBe('partial');
    expect(res.body.scan.coverage.find((c) => c.check === 'osv').notChecked[0].reason).toBe(
      'osv:timeout',
    );
  });

  it('rate limits scan creation per client', async () => {
    app = makeApp({ scanLimit: { windowMs: 60_000, limit: 2 } });
    const { token, projectId, uploadId } = await setupUpload(
      { ms: '2.1.3' },
      {
        packuments: { ms: packumentFor('2.1.3') },
      },
    );
    expect((await scanUpload(token, projectId, uploadId)).status).toBe(201);
    expect((await scanUpload(token, projectId, uploadId)).status).toBe(201);
    const limited = await scanUpload(token, projectId, uploadId);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('uses the encoded registry name for a scoped package', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { '@scope/tool': '1.0.0' },
      { packuments: { '@scope/tool': packumentFor('1.0.0') } },
    );
    const res = await scanUpload(token, projectId, uploadId);
    expect(res.body.scan.status).toBe('completed');
    const urls = external.fake.fetchImpl.mock.calls.map(([url]) => url);
    expect(urls).toContain('https://registry.npmjs.org/@scope%2ftool');
    expect(urls).toContain('https://api.npmjs.org/downloads/point/last-week/@scope/tool');
  });

  it('returns 404 for an upload that does not exist', async () => {
    const { token, projectId } = await setupUpload({ ms: '2.1.3' }, {});
    const missing = new mongoose.Types.ObjectId().toString();
    const res = await scanUpload(token, projectId, missing);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('requires a token', async () => {
    const { projectId, uploadId } = await setupUpload({ ms: '2.1.3' }, {});
    const res = await request(app).post(`/api/projects/${projectId}/uploads/${uploadId}/scans`);
    expect(res.status).toBe(401);
  });
});

describe('scan reads', () => {
  it('lists scans newest first with pagination', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { ms: '2.1.3' },
      {
        packuments: { ms: packumentFor('2.1.3') },
      },
    );
    for (let i = 0; i < 3; i += 1) await scanUpload(token, projectId, uploadId);

    const first = await request(app)
      .get(`/api/projects/${projectId}/scans?limit=2`)
      .set(auth(token));
    expect(first.body).toMatchObject({ page: 1, limit: 2, total: 3 });
    expect(first.body.items).toHaveLength(2);
    expect(first.body.items[0]).not.toHaveProperty('findings');

    const second = await request(app)
      .get(`/api/projects/${projectId}/scans?page=2&limit=2`)
      .set(auth(token));
    expect(second.body.items).toHaveLength(1);
  });

  it('returns a scan with its summary and coverage', async () => {
    const { token, projectId, uploadId } = await setupUpload({ lodash: '4.17.15' }, lodashVuln);
    const created = await scanUpload(token, projectId, uploadId);
    const res = await request(app)
      .get(`/api/projects/${projectId}/scans/${created.body.scan.id}`)
      .set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.scan.counts).toMatchObject({ vulnerabilities: 1, vulnerablePackages: 1 });
    expect(res.body.scan.coverage).toHaveLength(3);
  });

  it('paginates findings sorted by risk, and filters by severity and type', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15', 'old-pkg': '1.0.0' },
      {
        ...lodashVuln,
        packuments: {
          lodash: packumentFor('4.17.15'),
          'old-pkg': packumentFor('1.0.0', { deprecated: 'use new-pkg' }),
        },
      },
    );
    const created = await scanUpload(token, projectId, uploadId);
    const base = `/api/projects/${projectId}/scans/${created.body.scan.id}/findings`;

    const all = await request(app).get(base).set(auth(token));
    expect(all.body.total).toBe(2);
    expect(all.body.items.map((f) => [f.kind, f.score])).toEqual([
      ['vulnerability', 40],
      ['signal', 15],
    ]);

    const page2 = await request(app).get(`${base}?limit=1&page=2`).set(auth(token));
    expect(page2.body.items[0].kind).toBe('signal');

    const critical = await request(app).get(`${base}?severity=critical`).set(auth(token));
    expect(critical.body.total).toBe(1);

    const signals = await request(app).get(`${base}?type=signal`).set(auth(token));
    expect(signals.body.items.map((f) => f.signalKind)).toEqual(['deprecated']);
  });

  it('rejects invalid filters and unknown query fields with 400', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { ms: '2.1.3' },
      {
        packuments: { ms: packumentFor('2.1.3') },
      },
    );
    const created = await scanUpload(token, projectId, uploadId);
    const base = `/api/projects/${projectId}/scans/${created.body.scan.id}/findings`;
    for (const query of ['severity=severe', 'type=bogus', 'sort=name']) {
      const res = await request(app).get(`${base}?${query}`).set(auth(token));
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects a malformed scan id with 400', async () => {
    const { token, projectId } = await setupUpload({ ms: '2.1.3' }, {});
    const res = await request(app)
      .get(`/api/projects/${projectId}/scans/not-an-id`)
      .set(auth(token));
    expect(res.status).toBe(400);
  });

  it('requires a token to read scans', async () => {
    const { projectId } = await setupUpload({ ms: '2.1.3' }, {});
    const res = await request(app).get(`/api/projects/${projectId}/scans`);
    expect(res.status).toBe(401);
  });
});

describe('cross-user access', () => {
  it('returns 404 to another user for scan creation, list, read and findings', async () => {
    const owner = await setupUpload(
      { lodash: '4.17.15' },
      { ...lodashVuln, packuments: { lodash: packumentFor('4.17.15') } },
    );
    const created = await scanUpload(owner.token, owner.projectId, owner.uploadId);
    const scanId = created.body.scan.id;

    const intruder = await registerUser(app, { email: 'bob@example.com' });
    const token = intruder.body.token;

    const create = await scanUpload(token, owner.projectId, owner.uploadId);
    expect(create.status).toBe(404);

    const list = await request(app).get(`/api/projects/${owner.projectId}/scans`).set(auth(token));
    expect(list.status).toBe(404);

    const one = await request(app)
      .get(`/api/projects/${owner.projectId}/scans/${scanId}`)
      .set(auth(token));
    expect(one.status).toBe(404);

    const findings = await request(app)
      .get(`/api/projects/${owner.projectId}/scans/${scanId}/findings`)
      .set(auth(token));
    expect(findings.status).toBe(404);
  });

  it("does not return another user's scan through the intruder's own project", async () => {
    const owner = await setupUpload({ ms: '2.1.3' }, { packuments: { ms: packumentFor('2.1.3') } });
    const created = await scanUpload(owner.token, owner.projectId, owner.uploadId);

    const intruder = await registerUser(app, { email: 'bob@example.com' });
    const ownProject = await createProject(intruder.body.token, 'Mine');
    const res = await request(app)
      .get(`/api/projects/${ownProject}/scans/${created.body.scan.id}`)
      .set(auth(intruder.body.token));
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Scan not found');
  });
});

describe('deleting an upload or a project', () => {
  it('deletes the scans and findings of an upload', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15' },
      { ...lodashVuln },
    );
    const created = await scanUpload(token, projectId, uploadId);

    const del = await request(app)
      .delete(`/api/projects/${projectId}/uploads/${uploadId}`)
      .set(auth(token));
    expect(del.status).toBe(204);

    const read = await request(app)
      .get(`/api/projects/${projectId}/scans/${created.body.scan.id}`)
      .set(auth(token));
    expect(read.status).toBe(404);
    expect(await Finding.countDocuments({ upload: uploadId })).toBe(0);
  });

  it('deletes the scans and findings of a project', async () => {
    const { token, projectId, uploadId } = await setupUpload(
      { lodash: '4.17.15' },
      { ...lodashVuln },
    );
    await scanUpload(token, projectId, uploadId);

    const del = await request(app).delete(`/api/projects/${projectId}`).set(auth(token));
    expect(del.status).toBe(204);
    expect(await Scan.countDocuments({ project: projectId })).toBe(0);
    expect(await Finding.countDocuments({ project: projectId })).toBe(0);
  });
});
