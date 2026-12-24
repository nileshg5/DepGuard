import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiExplanation } from '../src/models/ai-explanation.model.js';
import { advisoryDigest, explanationKey } from '../src/services/ai/explain.keys.js';
import { clearCollections, startMongo, stopMongo } from './helpers.js';

let mongod;

beforeAll(async () => {
  mongod = await startMongo();
  await AiExplanation.syncIndexes();
});

afterAll(async () => {
  await stopMongo(mongod);
});

beforeEach(clearCollections);

const base = {
  advisoryId: 'GHSA-35jh-r3h4-6jhm',
  packageName: 'lodash',
  versions: ['4.17.15'],
  model: 'openai/gpt-oss-120b',
};

describe('explanationKey', () => {
  it('is the same for the same inputs, whatever the order of versions', () => {
    const a = explanationKey({ ...base, versions: ['1.0.0', '2.0.0', '1.0.0'] });
    const b = explanationKey({ ...base, versions: ['2.0.0', '1.0.0'] });
    expect(a).toBe(b);
  });

  it('differs when the advisory, package, versions or model differ', () => {
    const key = explanationKey(base);
    expect(explanationKey({ ...base, advisoryId: 'GHSA-other' })).not.toBe(key);
    expect(explanationKey({ ...base, packageName: 'minimist' })).not.toBe(key);
    expect(explanationKey({ ...base, versions: ['4.17.16'] })).not.toBe(key);
    expect(explanationKey({ ...base, model: 'other/model' })).not.toBe(key);
  });
});

describe('advisoryDigest', () => {
  const advisory = {
    summary: 'Command injection',
    severity: 'critical',
    fixedVersions: ['4.17.21'],
  };

  it('changes when the summary, severity or fixed versions change', () => {
    const digest = advisoryDigest(advisory);
    expect(advisoryDigest({ ...advisory, summary: 'Other text' })).not.toBe(digest);
    expect(advisoryDigest({ ...advisory, severity: 'high' })).not.toBe(digest);
    expect(advisoryDigest({ ...advisory, fixedVersions: ['4.17.22'] })).not.toBe(digest);
  });

  it('is the same for the same advisory data', () => {
    expect(advisoryDigest(advisory)).toBe(advisoryDigest({ ...advisory }));
  });
});

describe('AiExplanation model', () => {
  const doc = (overrides = {}) => ({
    key: explanationKey(base),
    digest: advisoryDigest({ summary: 's', severity: 'high', fixedVersions: [] }),
    advisoryId: base.advisoryId,
    packageName: base.packageName,
    model: base.model,
    text: 'A short answer.',
    generatedAt: new Date('2026-12-24T10:00:00Z'),
    ...overrides,
  });

  it('stores one answer per key', async () => {
    await AiExplanation.create(doc());
    await expect(AiExplanation.create(doc({ text: 'Second.' }))).rejects.toThrow(/duplicate key/);
  });

  it('holds only the public fields it is given', async () => {
    const saved = await AiExplanation.create(doc());
    const fields = Object.keys(saved.toObject()).sort();
    expect(fields).toEqual(
      [
        '_id',
        '__v',
        'advisoryId',
        'createdAt',
        'digest',
        'generatedAt',
        'key',
        'model',
        'packageName',
        'text',
        'updatedAt',
      ].sort(),
    );
  });
});
