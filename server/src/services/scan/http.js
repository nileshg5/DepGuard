import { scanConfig } from '../../config/scan.config.js';

// kind: 'timeout' | 'network' | 'http' | 'too-large' | 'malformed'
export class ExternalError extends Error {
  constructor(kind, message, { status = null, url = null } = {}) {
    super(message);
    this.name = 'ExternalError';
    this.kind = kind;
    this.status = status;
    this.url = url;
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

function errorKindFrom(err) {
  return err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'network';
}

// One request with a timeout. Retries network errors, timeouts, 429 and 5xx with exponential backoff.
// Any other failure is thrown at once. Resolves to { status, json }.
export async function fetchJson(
  url,
  {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = scanConfig.http.timeoutMs,
    retries = scanConfig.http.retries,
    backoffMs = scanConfig.http.backoffMs,
    maxBodyBytes = scanConfig.http.maxBodyBytes,
    fetchImpl = globalThis.fetch,
    wait = delay,
  } = {},
) {
  for (let attempt = 0; ; attempt += 1) {
    const canRetry = attempt < retries;
    try {
      const res = await fetchImpl(url, {
        method,
        headers: { accept: 'application/json', ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        if (isRetryableStatus(res.status) && canRetry) {
          await wait(backoffMs * 2 ** attempt);
          continue;
        }
        throw new ExternalError('http', `HTTP ${res.status}`, { status: res.status, url });
      }

      const declared = Number(res.headers?.get?.('content-length'));
      if (Number.isFinite(declared) && declared > maxBodyBytes) {
        throw new ExternalError('too-large', 'Response exceeds the size limit', { url });
      }

      const text = await res.text();
      if (Buffer.byteLength(text) > maxBodyBytes) {
        throw new ExternalError('too-large', 'Response exceeds the size limit', { url });
      }

      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new ExternalError('malformed', 'Response is not valid JSON', { url });
      }
      return { status: res.status, json };
    } catch (err) {
      if (err instanceof ExternalError) throw err;
      const kind = errorKindFrom(err);
      if (canRetry) {
        await wait(backoffMs * 2 ** attempt);
        continue;
      }
      throw new ExternalError(kind, kind === 'timeout' ? 'Request timed out' : err.message, {
        url,
      });
    }
  }
}

// Runs fn over items with at most `limit` in flight. Every item settles; nothing rejects.
export async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      try {
        results[index] = { status: 'fulfilled', value: await fn(items[index], index) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}
