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

async function seedScan({ status = 'completed', coverage = [], error } = {}) {
  const scan = await Scan.create({
    owner,
    project: project.id,
    upload: upload.id,
    status,
    approximate: false,
    startedAt: new Date(),
    finishedAt: new Date(),
    riskScore: 40,
    packageNames: ['minimist', 'left-pad'],
    coverage,
    ...(error ? { error } : {}),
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
    affectedRanges: [{ introduced: '0.0.0', end: '1.2.6', endInclusive: false }],
    score: 20,
    approximate: false,
  });
  return scan;
}

const exportFor = (scanId, format, who = token) =>
  request(app)
    .get(`/api/projects/${project.id}/scans/${scanId}/export`)
    .query({ format })
    .set(auth(who));

describe('GET /api/projects/:projectId/scans/:scanId/export', () => {
  it('returns a Markdown report with a safe attachment filename', async () => {
    const scan = await seedScan();

    const res = await exportFor(scan.id, 'md');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/markdown/);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="depguard-shop-${scan.id}.md"`,
    );
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.text).toContain('# DepGuard scan report: Shop');
    expect(res.text).toContain('## Findings');
    expect(res.text).toContain('minimist');
    expect(res.text).toContain('GHSA\\-minimist');
    expect(res.text).toContain('## Fix advice');
    expect(res.text).not.toContain('## AI');
    expect(res.text).not.toContain('Warning');
  });

  it('returns a CSV report with a header row, findings and fix advice', async () => {
    const scan = await seedScan();

    const res = await exportFor(scan.id, 'csv');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/csv/);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="depguard-shop-${scan.id}.csv"`,
    );
    const lines = res.text.trimEnd().split('\r\n');
    expect(lines[0]).toMatch(/^record_type,scan_status,scan_warning,project,/);
    expect(lines.some((line) => line.startsWith('scan,completed,'))).toBe(true);
    expect(lines.some((line) => line.startsWith('finding,completed,'))).toBe(true);
    expect(lines.some((line) => line.includes('GHSA-minimist'))).toBe(true);
    expect(lines.some((line) => line.startsWith('fix_advice,completed,'))).toBe(true);
  });

  it('puts a partial-scan warning and the not-checked list at the top of Markdown', async () => {
    const scan = await seedScan({
      status: 'partial',
      coverage: [
        {
          check: 'osv',
          status: 'partial',
          notChecked: [{ name: 'left-pad', version: '1.0.0', reason: 'osv-detail:timeout' }],
        },
      ],
    });

    const res = await exportFor(scan.id, 'md');

    expect(res.status).toBe(200);
    const text = res.text;
    expect(text).toContain('This scan is incomplete.');
    expect(text).toContain('left-pad');
    expect(text.indexOf('This scan is incomplete.')).toBeLessThan(text.indexOf('## Scan'));
  });

  it('shows status and warning on every CSV row for a partial scan', async () => {
    const scan = await seedScan({
      status: 'partial',
      coverage: [
        {
          check: 'osv',
          status: 'partial',
          notChecked: [{ name: 'left-pad', version: '1.0.0', reason: 'osv-detail:timeout' }],
        },
      ],
    });

    const res = await exportFor(scan.id, 'csv');
    const dataLines = res.text.trimEnd().split('\r\n').slice(1);

    expect(dataLines.length).toBeGreaterThan(1);
    for (const line of dataLines) {
      expect(line).toContain(',partial,');
    }
    expect(res.text).toContain('not_checked');
  });

  it('warns clearly when the scan failed', async () => {
    const scan = await seedScan({ status: 'failed', error: 'OSV.dev did not answer' });

    const res = await exportFor(scan.id, 'md');

    expect(res.text).toContain('This scan could not check the packages.');
    expect(res.text.indexOf('could not check the packages')).toBeLessThan(
      res.text.indexOf('## Scan'),
    );
  });

  it('neutralises spreadsheet formulas in the project name in CSV', async () => {
    await Project.updateOne({ _id: project.id }, { name: '=HYPERLINK("http://evil.test")' });
    const scan = await seedScan();

    const res = await exportFor(scan.id, 'csv');

    expect(res.text).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
    expect(res.text).not.toMatch(/(^|,)=HYPERLINK/m);
  });

  it('escapes markup in the project name in Markdown', async () => {
    await Project.updateOne({ _id: project.id }, { name: '<img src=x onerror=alert(1)>' });
    const scan = await seedScan();

    const res = await exportFor(scan.id, 'md');

    expect(res.text).toContain('# DepGuard scan report: \\<img src=x onerror=alert(1)\\>');
    expect(res.text).not.toMatch(/(^|[^\\])<img/);
  });

  it('returns 400 when the format is missing or unknown', async () => {
    const scan = await seedScan();

    const missing = await request(app)
      .get(`/api/projects/${project.id}/scans/${scan.id}/export`)
      .set(auth(token));
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');

    const unknown = await exportFor(scan.id, 'pdf');
    expect(unknown.status).toBe(400);
    expect(unknown.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 401 when not signed in', async () => {
    const scan = await seedScan();
    const res = await request(app)
      .get(`/api/projects/${project.id}/scans/${scan.id}/export`)
      .query({ format: 'md' });
    expect(res.status).toBe(401);
  });

  it('returns 404 to another user for both formats', async () => {
    const scan = await seedScan();
    const intruder = await registerUser(app, { email: 'grace@example.com' });

    const md = await exportFor(scan.id, 'md', intruder.body.token);
    const csv = await exportFor(scan.id, 'csv', intruder.body.token);

    expect(md.status).toBe(404);
    expect(csv.status).toBe(404);
    expect(md.text).not.toContain('minimist');
    expect(csv.text).not.toContain('minimist');
  });
});
