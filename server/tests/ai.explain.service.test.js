import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiExplanation } from '../src/models/ai-explanation.model.js';
import { explainFinding, validateAdvice } from '../src/services/ai/explain.service.js';
import { publicAdvisoryInput } from '../src/services/ai/explain.prompt.js';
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

const FINDING = {
  packageName: 'lodash',
  versions: ['4.17.15'],
  osvId: 'GHSA-35jh-r3h4-6jhm',
  summary: 'Command injection in lodash',
  severity: 'critical',
  fixedVersions: ['4.17.21'],
};

const GOOD_TEXT =
  'This flaw lets attackers run commands through template input. Your 4.17.15 install is affected. Move to 4.17.21 or later.';

const config = { chatUrl: 'https://groq.test', timeoutMs: 1000, maxTokens: 400, temperature: 0.2 };

// A fake Groq that answers with the given text and counts its calls.
function fakeGroq(text = GOOD_TEXT) {
  const fetchImpl = vi.fn(
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 }),
  );
  return fetchImpl;
}

const run = (overrides = {}) =>
  explainFinding({
    finding: FINDING,
    apiKey: 'gsk_test',
    model: 'test/model',
    fetchImpl: overrides.fetchImpl ?? fakeGroq(),
    config,
    ...overrides,
  });

describe('explainFinding', () => {
  it('asks Groq on a miss, returns the answer, and stores it', async () => {
    const fetchImpl = fakeGroq();
    const result = await run({ fetchImpl });

    expect(result).toMatchObject({ text: GOOD_TEXT, model: 'test/model', cached: false });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await AiExplanation.countDocuments()).toBe(1);
  });

  it('serves a repeat from the cache with no second Groq call', async () => {
    const fetchImpl = fakeGroq();
    await run({ fetchImpl });
    const again = await run({ fetchImpl });

    expect(again).toMatchObject({ text: GOOD_TEXT, cached: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('asks again and replaces the answer when the advisory data has changed', async () => {
    const first = fakeGroq();
    await run({ fetchImpl: first });

    const second = fakeGroq('A changed answer. Your 4.17.15 install is affected.');
    const changed = { ...FINDING, summary: 'Command injection, now with more detail' };
    const result = await explainFinding({
      finding: changed,
      apiKey: 'gsk_test',
      model: 'test/model',
      fetchImpl: second,
      config,
    });

    expect(result.cached).toBe(false);
    expect(second).toHaveBeenCalledTimes(1);
    expect(await AiExplanation.countDocuments()).toBe(1);
    expect((await AiExplanation.findOne()).text).toBe(result.text);
  });

  it('does not cache a failed call, so the next request asks again', async () => {
    const failing = vi.fn(async () => new Response('boom', { status: 500 }));
    await expect(run({ fetchImpl: failing })).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(await AiExplanation.countDocuments()).toBe(0);

    const fetchImpl = fakeGroq();
    const result = await run({ fetchImpl });
    expect(result.cached).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refuses a finding without an advisory ID', async () => {
    await expect(
      explainFinding({
        finding: { ...FINDING, osvId: null },
        apiKey: 'k',
        model: 'm',
        fetchImpl: fakeGroq(),
        config,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'NOT_EXPLAINABLE' });
  });
});

describe('validateAdvice', () => {
  const input = publicAdvisoryInput(FINDING);

  it('accepts a plain answer that uses only the given versions', () => {
    expect(validateAdvice(GOOD_TEXT, input)).toBe(GOOD_TEXT);
  });

  it('refuses a version that is not in the data', () => {
    expect(() => validateAdvice('Upgrade to 9.9.9 to be safe.', input)).toThrow(
      /could not be used/,
    );
  });

  it('refuses a package-manager command', () => {
    expect(() => validateAdvice('Run npm install lodash@4.17.21 now.', input)).toThrow(
      /could not be used/,
    );
  });

  it('refuses an answer over the length limit, rather than cutting it', () => {
    const long = 'x'.repeat(1201);
    expect(() => validateAdvice(long, input)).toThrow(/could not be used/);
  });

  it('refuses an empty answer', () => {
    expect(() => validateAdvice('  ', input)).toThrow(/could not be used/);
  });
});
