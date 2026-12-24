import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, queryString, request, setUnauthorizedHandler } from './client.js';
import { compareScans, listProjects, uploadFiles } from './endpoints.js';

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let fetchMock;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setUnauthorizedHandler(null);
});

describe('request', () => {
  it('sends the bearer token and a JSON body, and returns the parsed response', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { ok: true }));

    const data = await request('/api/projects', {
      method: 'POST',
      token: 't1',
      body: { name: 'A' },
    });

    expect(data).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/projects$/);
    expect(init.headers.authorization).toBe('Bearer t1');
    expect(init.headers['content-type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ name: 'A' });
  });

  it('turns the server error envelope into an ApiError with its code and message', async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, { error: { code: 'CONFLICT', message: 'Email already registered' } }),
    );

    const err = await request('/api/auth/register', { method: 'POST', body: {} }).catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'Email already registered',
    });
  });

  it('calls the unauthorized handler when a request that sent a token gets 401', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    fetchMock.mockResolvedValueOnce(json(401, { error: { code: 'UNAUTHORIZED', message: 'x' } }));

    await expect(listProjects('expired-token')).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].status).toBe(401);
  });

  it('does not treat a 401 without a token (wrong password at sign-in) as an expired session', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    fetchMock.mockResolvedValueOnce(
      json(401, { error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' } }),
    );

    const err = await request('/api/auth/login', { method: 'POST', body: {} }).catch((e) => e);

    expect(err.message).toBe('Invalid email or password');
    expect(handler).not.toHaveBeenCalled();
  });

  it('reports a network failure as code NETWORK', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(listProjects('t')).rejects.toMatchObject({ code: 'NETWORK', status: 0 });
  });

  it('returns null for 204 responses', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(request('/api/projects/x', { method: 'DELETE', token: 't' })).resolves.toBeNull();
  });

  it('gives a code from the status when the error body is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));

    const err = await request('/api/projects').catch((e) => e);

    expect(err).toMatchObject({ status: 502, code: 'HTTP_502' });
  });
});

describe('endpoints', () => {
  it('sends the upload under the packageJson and packageLock field names', async () => {
    fetchMock.mockResolvedValueOnce(json(201, { upload: { id: 'u1' } }));
    const lock = new File(['{}'], 'package-lock.json', { type: 'application/json' });

    await uploadFiles('t', 'p1', { packageLock: lock });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/projects\/p1\/uploads$/);
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body.has('packageLock')).toBe(true);
    expect(init.body.has('packageJson')).toBe(false);
    expect(init.headers['content-type']).toBeUndefined();
  });

  it('builds the compare query from base and head', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {}));

    await compareScans('t', 'p1', 'b1', 'h1');

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/projects\/p1\/compare\?base=b1&head=h1$/);
  });
});

describe('queryString', () => {
  it('leaves out empty values and keeps zero', () => {
    expect(queryString({ page: 2, severity: '', status: undefined, limit: 0 })).toBe(
      '?page=2&limit=0',
    );
    expect(queryString({})).toBe('');
  });
});
