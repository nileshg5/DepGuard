import { describe, expect, it } from 'vitest';
import { DEFAULT_GROQ_MODEL, loadEnv } from '../src/config/env.js';

const REQUIRED_ENV = {
  PORT: '5000',
  CLIENT_URL: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://example.test/depguard',
  JWT_SECRET: 'x'.repeat(40),
  JWT_EXPIRES_IN: '1h',
};

describe('loadEnv: optional Groq settings', () => {
  it('starts without GROQ_API_KEY and reports no key', () => {
    const env = loadEnv({ ...REQUIRED_ENV });
    expect(env.groq.apiKey).toBeNull();
    expect(env.groq.model).toBe(DEFAULT_GROQ_MODEL);
  });

  it('treats a blank key as not set', () => {
    const env = loadEnv({ ...REQUIRED_ENV, GROQ_API_KEY: '   ' });
    expect(env.groq.apiKey).toBeNull();
  });

  it('trims the key and uses it when set', () => {
    const env = loadEnv({ ...REQUIRED_ENV, GROQ_API_KEY: '  gsk_test_value  ' });
    expect(env.groq.apiKey).toBe('gsk_test_value');
  });

  it('uses GROQ_MODEL when set, and the default when blank', () => {
    expect(loadEnv({ ...REQUIRED_ENV, GROQ_MODEL: 'llama-test-model' }).groq.model).toBe(
      'llama-test-model',
    );
    expect(loadEnv({ ...REQUIRED_ENV, GROQ_MODEL: '  ' }).groq.model).toBe(DEFAULT_GROQ_MODEL);
  });

  it('still refuses to start when a required variable is missing', () => {
    const rest = { ...REQUIRED_ENV, JWT_SECRET: undefined };
    expect(() => loadEnv({ ...rest, GROQ_API_KEY: 'gsk_test_value' })).toThrow(/JWT_SECRET/);
  });
});
