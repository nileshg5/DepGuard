import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Finding } from '../src/models/finding.model.js';
import { Scan } from '../src/models/scan.model.js';
import { fingerprintFor } from '../src/services/scan/fingerprint.js';
import { clearCollections, startMongo, stopMongo } from './helpers.js';

let mongod;

beforeAll(async () => {
  mongod = await startMongo();
  await Finding.syncIndexes();
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(clearCollections);

const ids = () => ({
  project: new mongoose.Types.ObjectId(),
  owner: new mongoose.Types.ObjectId(),
  upload: new mongoose.Types.ObjectId(),
});

describe('fingerprintFor', () => {
  it('is the same for the same package and advisory', () => {
    const a = fingerprintFor({
      projectId: 'p1',
      ecosystem: 'npm',
      packageName: 'x',
      key: 'GHSA-1',
    });
    const b = fingerprintFor({
      projectId: 'p1',
      ecosystem: 'npm',
      packageName: 'x',
      key: 'GHSA-1',
    });
    expect(a).toBe(b);
  });

  it('differs by project, package or advisory', () => {
    const base = { projectId: 'p1', ecosystem: 'npm', packageName: 'x', key: 'GHSA-1' };
    const values = new Set([
      fingerprintFor(base),
      fingerprintFor({ ...base, projectId: 'p2' }),
      fingerprintFor({ ...base, packageName: 'y' }),
      fingerprintFor({ ...base, key: 'GHSA-2' }),
    ]);
    expect(values.size).toBe(4);
  });
});

describe('Scan model', () => {
  it('fills counts and coverage defaults', async () => {
    const scan = await Scan.create({
      ...ids(),
      status: 'running',
      approximate: false,
      startedAt: new Date(),
    });
    expect(scan.riskScore).toBe(0);
    expect(scan.counts.bySeverity.critical).toBe(0);
    expect(scan.coverage).toEqual([]);
    expect(scan.error).toBeNull();
  });

  it('rejects an unknown status', async () => {
    await expect(
      Scan.create({ ...ids(), status: 'done', approximate: false, startedAt: new Date() }),
    ).rejects.toThrow();
  });
});

describe('Finding model', () => {
  const base = (scan, extra = {}) => ({
    scan,
    ...ids(),
    fingerprint: 'fp-1',
    kind: 'vulnerability',
    packageName: 'lodash',
    direct: true,
    dev: false,
    score: 25,
    approximate: false,
    ...extra,
  });

  it('keeps one finding per fingerprint within a scan', async () => {
    const scan = new mongoose.Types.ObjectId();
    await Finding.create(base(scan));
    await expect(Finding.create(base(scan))).rejects.toMatchObject({ code: 11000 });
  });

  it('allows the same fingerprint in a different scan', async () => {
    await Finding.create(base(new mongoose.Types.ObjectId()));
    await expect(Finding.create(base(new mongoose.Types.ObjectId()))).resolves.toBeTruthy();
  });

  it('rejects an unknown severity', async () => {
    const scan = new mongoose.Types.ObjectId();
    await expect(Finding.create(base(scan, { severity: 'severe' }))).rejects.toThrow();
  });
});
