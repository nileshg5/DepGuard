import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Project } from '../src/models/project.model.js';
import { User } from '../src/models/user.model.js';
import {
  APP_CONFIG,
  HIGH_RATE_LIMITS,
  clearCollections,
  registerUser,
  startMongo,
  stopMongo,
} from './helpers.js';

const projectsPath = '/api/projects';
const MISSING_ID = '64b000000000000000000000';

describe('projects', () => {
  let mongod;
  let app;
  let alice;
  let bob;

  async function createAs(user, body) {
    return request(app).post(projectsPath).set('Authorization', `Bearer ${user.token}`).send(body);
  }

  beforeAll(async () => {
    mongod = await startMongo();
    await Promise.all([User.syncIndexes(), Project.syncIndexes()]);
    app = createApp({ ...APP_CONFIG, rateLimits: HIGH_RATE_LIMITS });
    const aliceRes = await registerUser(app, { email: 'alice@example.com' });
    const bobRes = await registerUser(app, { email: 'bob@example.com' });
    alice = { token: aliceRes.body.token, id: aliceRes.body.user.id };
    bob = { token: bobRes.body.token, id: bobRes.body.user.id };
  });

  afterEach(async () => {
    await Project.deleteMany({});
  });

  afterAll(async () => {
    await clearCollections();
    await stopMongo(mongod);
  });

  describe('POST /api/projects', () => {
    it('creates a project owned by the caller', async () => {
      const res = await createAs(alice, { name: 'Shop', description: 'Storefront app' });

      expect(res.status).toBe(201);
      expect(res.body.project).toMatchObject({ name: 'Shop', description: 'Storefront app' });
      expect(res.body.project).not.toHaveProperty('owner');
      const stored = await Project.findById(res.body.project.id);
      expect(stored.owner.toString()).toBe(alice.id);
    });

    it('requires a token', async () => {
      const res = await request(app).post(projectsPath).send({ name: 'Shop' });

      expect(res.status).toBe(401);
    });

    it('returns 409 for a duplicate name owned by the same user', async () => {
      await createAs(alice, { name: 'Shop' });
      const res = await createAs(alice, { name: 'Shop' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONFLICT');
    });

    it('allows the same name for a different owner', async () => {
      await createAs(alice, { name: 'Shared name' });
      const res = await createAs(bob, { name: 'Shared name' });

      expect(res.status).toBe(201);
    });

    it.each([
      ['owner field injected', { name: 'Shop', owner: MISSING_ID }],
      ['unknown field', { name: 'Shop', extra: true }],
      ['missing name', { description: 'no name' }],
      ['name as operator object', { name: { $ne: '' } }],
      ['blank name', { name: '   ' }],
    ])('rejects %s with 400', async (_label, body) => {
      const res = await createAs(alice, body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await Project.countDocuments()).toBe(0);
    });
  });

  describe('GET /api/projects', () => {
    it('returns only the caller’s projects with pagination metadata', async () => {
      await createAs(alice, { name: 'A1' });
      await createAs(alice, { name: 'A2' });
      await createAs(alice, { name: 'A3' });
      await createAs(bob, { name: 'B1' });

      const first = await request(app)
        .get(`${projectsPath}?page=1&limit=2`)
        .set('Authorization', `Bearer ${alice.token}`);
      const second = await request(app)
        .get(`${projectsPath}?page=2&limit=2`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ page: 1, limit: 2, total: 3 });
      expect(first.body.items).toHaveLength(2);
      expect(second.body.items).toHaveLength(1);
      const names = [...first.body.items, ...second.body.items].map((p) => p.name).sort();
      expect(names).toEqual(['A1', 'A2', 'A3']);
    });

    it('uses default page and limit when none are given', async () => {
      await createAs(alice, { name: 'Only' });
      const res = await request(app)
        .get(projectsPath)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.body).toMatchObject({ page: 1, limit: 20, total: 1 });
    });

    it.each([
      ['page zero', '?page=0'],
      ['limit above 100', '?limit=101'],
      ['non-numeric page', '?page=abc'],
      ['operator-style value', '?page=%7B%22%24ne%22%3A1%7D'],
      ['repeated parameter', '?page=1&page=2'],
      ['unknown query field', '?sort=name'],
    ])('rejects %s with 400', async (_label, query) => {
      const res = await request(app)
        .get(`${projectsPath}${query}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /api/projects/:id', () => {
    it('returns the caller’s own project', async () => {
      const created = await createAs(alice, { name: 'Mine' });
      const res = await request(app)
        .get(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(200);
      expect(res.body.project.name).toBe('Mine');
    });

    it('returns 404 for another user’s project', async () => {
      const created = await createAs(bob, { name: 'Bobs' });
      const res = await request(app)
        .get(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('returns 404 for an id that does not exist', async () => {
      const res = await request(app)
        .get(`${projectsPath}/${MISSING_ID}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(404);
    });

    it('returns 400 for an invalid ObjectId', async () => {
      const res = await request(app)
        .get(`${projectsPath}/not-an-object-id`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /api/projects/:id', () => {
    it('updates the caller’s own project', async () => {
      const created = await createAs(alice, { name: 'Old' });
      const res = await request(app)
        .patch(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'New', description: 'Updated' });

      expect(res.status).toBe(200);
      expect(res.body.project).toMatchObject({ name: 'New', description: 'Updated' });
    });

    it('returns 404 and leaves the project unchanged when it belongs to another user', async () => {
      const created = await createAs(bob, { name: 'Bobs' });
      const res = await request(app)
        .patch(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Hijacked' });

      expect(res.status).toBe(404);
      const stored = await Project.findById(created.body.project.id);
      expect(stored.name).toBe('Bobs');
    });

    it('returns 409 when renaming to a name the owner already uses', async () => {
      await createAs(alice, { name: 'Taken' });
      const created = await createAs(alice, { name: 'Other' });
      const res = await request(app)
        .patch(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Taken' });

      expect(res.status).toBe(409);
    });

    it.each([
      ['empty body', {}],
      ['owner field', { owner: MISSING_ID }],
      ['unknown field', { status: 'closed' }],
    ])('rejects %s with 400', async (_label, body) => {
      const created = await createAs(alice, { name: 'Target' });
      const res = await request(app)
        .patch(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('DELETE /api/projects/:id', () => {
    it('deletes the caller’s own project', async () => {
      const created = await createAs(alice, { name: 'Gone' });
      const res = await request(app)
        .delete(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(204);
      expect(await Project.findById(created.body.project.id)).toBeNull();
    });

    it('returns 404 and keeps the project when it belongs to another user', async () => {
      const created = await createAs(bob, { name: 'Bobs' });
      const res = await request(app)
        .delete(`${projectsPath}/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(404);
      expect(await Project.findById(created.body.project.id)).not.toBeNull();
    });
  });
});
