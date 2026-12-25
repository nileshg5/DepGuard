// The one place that calls fetch. Every failure becomes an ApiError, so pages handle one shape.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler = null;

// Called with the ApiError when a request that carried a token gets a 401 (session ended).
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export function apiBaseUrl() {
  const base = import.meta.env.VITE_API_BASE_URL;
  if (!base) {
    throw new Error('VITE_API_BASE_URL is not set. Copy client/.env.example to client/.env.');
  }
  return base.replace(/\/$/, '');
}

// body: a plain object is sent as JSON. formData is sent as is (the browser sets the boundary).
export async function request(path, { method = 'GET', token, body, formData, signal } = {}) {
  const headers = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'Could not reach the server.');
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);

  if (!res.ok) throw apiErrorFrom(res, data, token);
  return data;
}

// Builds the ApiError for a failed response. A 401 on a signed-in request ends the session.
export function apiErrorFrom(res, data, token) {
  const error = data?.error ?? {};
  const apiError = new ApiError(res.status, error.code ?? `HTTP_${res.status}`, error.message);
  if (res.status === 401 && token && unauthorizedHandler) unauthorizedHandler(apiError);
  return apiError;
}

// Fetches a file (for example an export) with the same auth header and error shape as request.
// The token travels only in the header, never in the URL.
export async function download(path, { token, signal } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${apiBaseUrl()}${path}`, { method: 'GET', headers, signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'Could not reach the server.');
  }

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw apiErrorFrom(res, data, token);
  }
  const blob = await res.blob();
  return { blob, filename: filenameFrom(res.headers.get('content-disposition')) };
}

// Reads filename="..." from Content-Disposition, keeping only safe characters.
export function filenameFrom(disposition) {
  const match = /filename="([^"]+)"/.exec(disposition ?? '');
  const safe = (match?.[1] ?? '').replace(/[^A-Za-z0-9._-]/g, '');
  return safe || 'download';
}

// Builds ?a=1&b=2, leaving out empty values.
export function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}
