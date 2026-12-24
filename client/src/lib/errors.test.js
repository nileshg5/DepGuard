import { describe, expect, it } from 'vitest';
import { messageFor, SESSION_EXPIRED_MESSAGE } from './errors.js';

describe('messageFor', () => {
  it('explains a network failure', () => {
    expect(messageFor({ code: 'NETWORK', status: 0 })).toMatch(/Could not reach the server/);
  });

  it('shows the server message for 401 and 409 when there is one', () => {
    expect(
      messageFor({ status: 401, code: 'UNAUTHORIZED', message: 'Invalid email or password' }),
    ).toBe('Invalid email or password');
    expect(messageFor({ status: 409, code: 'CONFLICT', message: 'Email already registered' })).toBe(
      'Email already registered',
    );
  });

  it('explains 404, 413 and 429 in plain words', () => {
    expect(messageFor({ status: 404, code: 'NOT_FOUND' })).toMatch(/not found/);
    expect(messageFor({ status: 413, code: 'FILE_TOO_LARGE' })).toMatch(/5 MB/);
    expect(messageFor({ status: 429, code: 'RATE_LIMITED' })).toMatch(/Too many requests/);
  });

  it('uses the scan wording for 429 on scans', () => {
    expect(messageFor({ status: 429, code: 'RATE_LIMITED' }, { context: 'scan' })).toMatch(
      /scan limit/,
    );
  });

  it('gives a generic message for server errors and unknown failures', () => {
    expect(messageFor({ status: 500, code: 'INTERNAL_ERROR' })).toMatch(/server had a problem/);
    expect(messageFor(undefined)).toMatch(/Something went wrong/);
  });

  it('exposes the session-expired sentence used by the auth flow', () => {
    expect(SESSION_EXPIRED_MESSAGE).toBe('Your session expired. Sign in again.');
  });
});
