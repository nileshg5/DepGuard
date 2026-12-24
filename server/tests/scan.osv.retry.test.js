import { describe, expect, it, vi } from 'vitest';
import { scanConfig } from '../src/config/scan.config.js';
import { getVulnerability } from '../src/services/scan/osv.client.js';

const ID = 'GHSA-abcd-1234-wxyz';
const record = { id: ID };

// Never answers; only the abort signal ends the request, as a stalled connection would.
const hangs = (_url, { signal }) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });

const answers =
  (delayMs = 0) =>
  async () => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return new Response(JSON.stringify(record), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

const detailConfig = (overrides = {}) => ({
  ...scanConfig,
  osv: {
    ...scanConfig.osv,
    detailTimeoutMs: 20,
    detailRetries: 2,
    detailBackoffMs: 1,
    ...overrides,
  },
});

describe('OSV advisory detail retries', () => {
  it('retries a timed-out detail request and returns the record once a retry answers', async () => {
    const fetchImpl = vi.fn().mockImplementationOnce(hangs).mockImplementation(answers());

    const result = await getVulnerability(ID, { fetchImpl, config: detailConfig() });

    expect(result).toEqual(record);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gives up after detailRetries + 1 attempts and reports a timeout', async () => {
    const fetchImpl = vi.fn(hangs);

    await expect(getVulnerability(ID, { fetchImpl, config: detailConfig() })).rejects.toMatchObject(
      { kind: 'timeout' },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry when detailRetries is 0', async () => {
    const fetchImpl = vi.fn(hangs);

    await expect(
      getVulnerability(ID, { fetchImpl, config: detailConfig({ detailRetries: 0 }) }),
    ).rejects.toMatchObject({ kind: 'timeout' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('uses the detail timeout, not the batch timeout', async () => {
    // The batch timeout here is 1 ms, so a request using it would always time out.
    const config = detailConfig({ detailTimeoutMs: 5_000 });
    config.http = { ...config.http, timeoutMs: 1 };
    const fetchImpl = vi.fn(answers(50));

    await expect(getVulnerability(ID, { fetchImpl, config })).resolves.toEqual(record);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('ships a detail timeout longer than the batch timeout and retries them', () => {
    expect(scanConfig.osv.detailTimeoutMs).toBeGreaterThan(scanConfig.http.timeoutMs);
    expect(scanConfig.osv.detailRetries).toBeGreaterThan(0);
  });
});
