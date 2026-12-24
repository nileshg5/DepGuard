import { describe, expect, it, vi } from 'vitest';
import { ExternalError, fetchJson, mapWithConcurrency } from '../src/services/scan/http.js';

const URL = 'https://example.test/a';
const json = (body) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

// Returns responses in order; a function entry is called with the URL instead.
function sequenceFetch(entries) {
  const queue = [...entries];
  return vi.fn(async (url) => {
    const next = queue.shift();
    if (!next) throw new Error(`unexpected request to ${url}`);
    return typeof next === 'function' ? next(url) : next;
  });
}

// Never answers; rejects only when the request's timeout signal fires.
function hangUntilAborted(_url, { signal }) {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
  });
}

const noWait = async () => {};
const base = { wait: noWait, backoffMs: 1, retries: 2, timeoutMs: 1000 };
const get = (options) => fetchJson(URL, { ...base, ...options });
function failureOf(promise) {
  return promise.then(
    () => null,
    (err) => err,
  );
}

describe('fetchJson', () => {
  it('returns parsed JSON on success', async () => {
    const fetchImpl = sequenceFetch([json({ ok: true })]);
    const result = await get({ fetchImpl });
    expect(result).toEqual({ status: 200, json: { ok: true } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('sends the JSON body on POST', async () => {
    const fetchImpl = sequenceFetch([json({})]);
    await get({ fetchImpl, method: 'POST', body: { a: 1 } });
    const init = fetchImpl.mock.calls[0][1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"a":1}');
  });

  it('retries a 5xx and then succeeds', async () => {
    const fetchImpl = sequenceFetch([new Response('x', { status: 503 }), json({ ok: 1 })]);
    const result = await get({ fetchImpl });
    expect(result.json).toEqual({ ok: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('retries a 429 and then succeeds', async () => {
    const fetchImpl = sequenceFetch([new Response('x', { status: 429 }), json({ ok: 1 })]);
    const result = await get({ fetchImpl });
    expect(result.json).toEqual({ ok: 1 });
  });

  it('gives up after the retry limit and reports the HTTP status', async () => {
    const fetchImpl = sequenceFetch([
      new Response('x', { status: 500 }),
      new Response('x', { status: 500 }),
      new Response('x', { status: 500 }),
    ]);
    const error = await failureOf(get({ fetchImpl }));
    expect(error).toBeInstanceOf(ExternalError);
    expect(error.kind).toBe('http');
    expect(error.status).toBe(500);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 404', async () => {
    const fetchImpl = sequenceFetch([new Response('nope', { status: 404 })]);
    const error = await failureOf(get({ fetchImpl }));
    expect(error.kind).toBe('http');
    expect(error.status).toBe(404);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('times out a request that never answers and reports kind timeout', async () => {
    const fetchImpl = vi.fn(hangUntilAborted);
    const error = await failureOf(get({ fetchImpl, timeoutMs: 20, retries: 1 }));
    expect(error).toBeInstanceOf(ExternalError);
    expect(error.kind).toBe('timeout');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('retries a network error and reports kind network when retries run out', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const error = await failureOf(get({ fetchImpl, retries: 1 }));
    expect(error.kind).toBe('network');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('rejects a response declared larger than the limit before reading it', async () => {
    const declared = new Response('{}', {
      status: 200,
      headers: { 'content-length': '999999' },
    });
    const fetchImpl = sequenceFetch([declared]);
    const error = await failureOf(get({ fetchImpl, maxBodyBytes: 100 }));
    expect(error.kind).toBe('too-large');
  });

  it('rejects a body larger than the limit even without a content-length', async () => {
    const big = new Response('x'.repeat(500), { status: 200 });
    const error = await failureOf(get({ fetchImpl: sequenceFetch([big]), maxBodyBytes: 100 }));
    expect(error.kind).toBe('too-large');
  });

  it('reports malformed JSON without retrying', async () => {
    const fetchImpl = sequenceFetch([new Response('<html>', { status: 200 })]);
    const error = await failureOf(get({ fetchImpl }));
    expect(error.kind).toBe('malformed');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('mapWithConcurrency', () => {
  it('keeps input order and never runs more than the limit at once', async () => {
    let active = 0;
    let peak = 0;
    const results = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return value * 10;
    });
    expect(peak).toBeLessThanOrEqual(2);
    expect(results.map((r) => r.value)).toEqual([10, 20, 30, 40, 50]);
  });

  it('settles failing items without rejecting the whole batch', async () => {
    const results = await mapWithConcurrency([1, 2, 3], 3, async (value) => {
      if (value === 2) throw new Error('boom');
      return value;
    });
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled']);
    expect(results[1].reason.message).toBe('boom');
  });

  it('handles an empty list', async () => {
    expect(await mapWithConcurrency([], 4, async () => 1)).toEqual([]);
  });
});
