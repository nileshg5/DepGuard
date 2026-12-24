import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Finding } from '../src/models/finding.model.js';
import { Project } from '../src/models/project.model.js';
import { Scan } from '../src/models/scan.model.js';
import {
  failStaleScans,
  STALE_SCAN_ERROR,
  STALE_SCAN_MS,
} from '../src/services/scan/scan.cleanup.js';
import { NOW as NOW_MS } from './scan.fakes.js';
import { clearCollections, startMongo, stopMongo } from './helpers.js';

const NOW = new Date(NOW_MS);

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

async function makeScan({ status, startedAt, projectId = project.id }) {
  return Scan.create({
    owner,
    project: projectId,
    upload: new mongoose.Types.ObjectId(),
    status,
    approximate: false,
    startedAt,
    finishedAt: status === 'running' ? null : startedAt,
  });
}

async function makeFinding(scan) {
  return Finding.create({
    scan: scan.id,
    project: scan.project,
    owner,
    upload: scan.upload,
    fingerprint: `fp-${new mongoose.Types.ObjectId()}`,
    kind: 'vulnerability',
    ecosystem: 'npm',
    packageName: 'lodash',
    versions: ['4.17.20'],
    direct: true,
    dev: false,
    osvId: 'GHSA-test',
    severity: 'high',
    severitySource: 'cvss3',
    score: 10,
    approximate: false,
  });
}

const longAgo = () => new Date(NOW.getTime() - STALE_SCAN_MS - 60_000);
const justNow = () => new Date(NOW.getTime() - 60_000);

describe('failStaleScans', () => {
  it('marks a running scan older than the threshold as failed and removes its findings', async () => {
    const stale = await makeScan({ status: 'running', startedAt: longAgo() });
    await makeFinding(stale);

    const changed = await failStaleScans({ now: NOW });

    expect(changed).toBe(1);
    const reloaded = await Scan.findById(stale.id);
    expect(reloaded.status).toBe('failed');
    expect(reloaded.error).toBe(STALE_SCAN_ERROR);
    expect(reloaded.finishedAt).toEqual(NOW);
    expect(await Finding.countDocuments({ scan: stale.id })).toBe(0);
  });

  it('leaves a running scan that started within the threshold alone', async () => {
    const fresh = await makeScan({ status: 'running', startedAt: justNow() });
    await makeFinding(fresh);

    expect(await failStaleScans({ now: NOW })).toBe(0);

    expect((await Scan.findById(fresh.id)).status).toBe('running');
    expect(await Finding.countDocuments({ scan: fresh.id })).toBe(1);
  });

  it('never touches scans that already finished', async () => {
    const done = await makeScan({ status: 'completed', startedAt: longAgo() });
    const partial = await makeScan({ status: 'partial', startedAt: longAgo() });
    await makeFinding(done);

    expect(await failStaleScans({ now: NOW })).toBe(0);

    expect((await Scan.findById(done.id)).status).toBe('completed');
    expect((await Scan.findById(partial.id)).status).toBe('partial');
    expect(await Finding.countDocuments({ scan: done.id })).toBe(1);
  });

  it('can be limited to one project', async () => {
    const other = await Project.create({ owner, name: 'Other' });
    const mine = await makeScan({ status: 'running', startedAt: longAgo() });
    const theirs = await makeScan({
      status: 'running',
      startedAt: longAgo(),
      projectId: other.id,
    });

    expect(await failStaleScans({ now: NOW, projectId: project.id })).toBe(1);

    expect((await Scan.findById(mine.id)).status).toBe('failed');
    expect((await Scan.findById(theirs.id)).status).toBe('running');
  });
});
