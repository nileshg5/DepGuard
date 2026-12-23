import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { User } from '../src/models/user.model.js';
import {
  APP_CONFIG,
  HIGH_RATE_LIMITS,
  JWT_SECRET,
  clearCollections,
  registerUser,
  startMongo,
  stopMongo,
} from './helpers.js';

const PASSWORD = 'correct-horse-battery';
const FORGED_SECRET = 'another-secret-value-of-enough-length';

describe('auth', () => {
  let mongod;
  let app;

  beforeAll(async () => {
    mongod = await startMongo();
    await User.syncIndexes();
    app = createApp({ ...APP_CONFIG, rateLimits: HIGH_RATE_LIMITS });
  });

  afterEach(async () => {
    await clearCollections();
  });

  afterAll(async () => {
    await stopMongo(mongod);
  });

  describe('POST /api/auth/register', () => {
    it('creates the user, lowercases the email and returns a token without the password hash', async () => {
      const res = await registerUser(app, {
        name: 'Ada',
        email: '  Ada@Example.COM ',
        password: PASSWORD,
      });

      expect(res.status).toBe(201);
      expect(res.body.user.email).toBe('ada@example.com');
      expect(res.body.user.name).toBe('Ada');
      expect(res.body.user).not.toHaveProperty('passwordHash');
      expect(typeof res.body.token).toBe('string');
      expect(res.text).not.toContain(PASSWORD);
      expect(res.text).not.toContain('passwordHash');
    });

    it('returns 409 when the email is already registered, ignoring case', async () => {
      await registerUser(app, { email: 'dup@example.com' });
      const res = await registerUser(app, { email: 'DUP@example.com' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it.each([
      ['missing name', { email: 'a@example.com', password: PASSWORD }],
      ['unknown field', { name: 'A', email: 'a@example.com', password: PASSWORD, role: 'admin' }],
      ['short password', { name: 'A', email: 'a@example.com', password: 'short' }],
      ['password over 72 bytes', { name: 'A', email: 'a@example.com', password: 'x'.repeat(73) }],
      ['email as operator object', { name: 'A', email: { $ne: '' }, password: PASSWORD }],
      ['numeric password', { name: 'A', email: 'a@example.com', password: 12345678 }],
      ['invalid email', { name: 'A', email: 'not-an-email', password: PASSWORD }],
    ])('rejects %s with 400 VALIDATION_ERROR', async (_label, body) => {
      const res = await request(app).post('/api/auth/register').send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await User.countDocuments()).toBe(0);
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns a token for correct credentials', async () => {
      await registerUser(app, { email: 'login@example.com' });
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'LOGIN@example.com', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(typeof res.body.token).toBe('string');
      expect(res.body.user).not.toHaveProperty('passwordHash');
    });

    it('returns the same 401 body for a wrong password and an unknown email', async () => {
      await registerUser(app, { email: 'exists@example.com' });

      const wrongPassword = await request(app)
        .post('/api/auth/login')
        .send({ email: 'exists@example.com', password: 'wrong-password-value' });
      const unknownEmail = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'wrong-password-value' });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
      expect(wrongPassword.body.error.message).toBe('Invalid email or password');
    });

    it('rejects a password over 72 bytes with 400', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'exists@example.com', password: 'x'.repeat(73) });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns the current user for a valid token', async () => {
      const registered = await registerUser(app, { email: 'me@example.com' });
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${registered.body.token}`);

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('me@example.com');
      expect(res.body.user).not.toHaveProperty('passwordHash');
    });

    it('returns 401 when no token is sent', async () => {
      const res = await request(app).get('/api/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('returns 401 for a non-Bearer scheme', async () => {
      const registered = await registerUser(app, { email: 'scheme@example.com' });
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Basic ${registered.body.token}`);

      expect(res.status).toBe(401);
    });

    it('returns 401 for a tampered token', async () => {
      const registered = await registerUser(app, { email: 'tamper@example.com' });
      const token = registered.body.token;
      const last = token.at(-1);
      const tampered = `${token.slice(0, -1)}${last === 'A' ? 'B' : 'A'}`;

      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tampered}`);

      expect(res.status).toBe(401);
    });

    it('returns 401 for an expired token signed with the right secret', async () => {
      const registered = await registerUser(app, { email: 'expired@example.com' });
      const exp = Math.floor(Date.now() / 1000) - 60;
      const expired = jwt.sign({ sub: registered.body.user.id, exp }, JWT_SECRET);

      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`);

      expect(res.status).toBe(401);
      expect(res.body.error.message).toBe('Authentication required');
    });

    it('returns 401 for a token signed with a different secret', async () => {
      const registered = await registerUser(app, { email: 'forged@example.com' });
      const forged = jwt.sign({ sub: registered.body.user.id }, FORGED_SECRET);

      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`);

      expect(res.status).toBe(401);
    });
  });

  describe('rate limiting', () => {
    it('returns 429 after the login limit is exceeded', async () => {
      const limitedApp = createApp({
        ...APP_CONFIG,
        rateLimits: {
          register: { windowMs: 60_000, limit: 1000 },
          login: { windowMs: 60_000, limit: 2 },
        },
      });

      const statuses = [];
      for (let i = 0; i < 3; i += 1) {
        const res = await request(limitedApp)
          .post('/api/auth/login')
          .send({ email: 'nobody@example.com', password: PASSWORD });
        statuses.push(res.status);
      }

      expect(statuses).toEqual([401, 401, 429]);
    });

    it('returns 429 RATE_LIMITED after the register limit is exceeded', async () => {
      const limitedApp = createApp({
        ...APP_CONFIG,
        rateLimits: {
          register: { windowMs: 60_000, limit: 1 },
          login: { windowMs: 60_000, limit: 1000 },
        },
      });

      await registerUser(limitedApp, { email: 'first@example.com' });
      const res = await registerUser(limitedApp, { email: 'second@example.com' });

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('RATE_LIMITED');
    });
  });
});
