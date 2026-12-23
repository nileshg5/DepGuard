import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Project } from '../src/models/project.model.js';
import { Upload } from '../src/models/upload.model.js';
import { User } from '../src/models/user.model.js';
import {
  APP_CONFIG,
  HIGH_RATE_LIMITS,
  clearCollections,
  registerUser,
  startMongo,
  stopMongo,
} from './helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(path.join(here, 'fixtures', name));
const MISSING_ID = '64b000000000000000000000';
const FIVE_MB = 5 * 1024 * 1024;

describe('uploads', () => {
  let mongod;
  let app;
  let alice;
  let bob;
  let projectId;

  const uploadsPath = () => `/api/projects/${projectId}/uploads`;

  function postUpload(token, attach, target = uploadsPath()) {
    const req = request(app).post(target).set('Authorization', `Bearer ${token}`);
    for (const [field, buffer, filename] of attach) {
      req.attach(field, buffer, filename);
    }
    return req;
  }

  beforeAll(async () => {
    mongod = await startMongo();
    await Promise.all([User.syncIndexes(), Project.syncIndexes(), Upload.syncIndexes()]);
    app = createApp({ ...APP_CONFIG, rateLimits: HIGH_RATE_LIMITS });
    const aliceRes = await registerUser(app, { email: 'alice@example.com' });
    const bobRes = await registerUser(app, { email: 'bob@example.com' });
    alice = { token: aliceRes.body.token, id: aliceRes.body.user.id };
    bob = { token: bobRes.body.token, id: bobRes.body.user.id };
    const created = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Storefront' });
    projectId = created.body.project.id;
  });

  afterEach(async () => {
    await Upload.deleteMany({});
  });

  afterAll(async () => {
    await clearCollections();
    await stopMongo(mongod);
  });

  describe('POST /api/projects/:projectId/uploads', () => {
    it('stores a lockfile upload with exact versions and counts', async () => {
      const res = await postUpload(alice.token, [
        ['packageLock', fixture('lockfile-v3-basic.json'), 'package-lock.json'],
      ]);

      expect(res.status).toBe(201);
      expect(res.body.upload).toMatchObject({
        projectId,
        sourceType: 'lockfile',
        approximate: false,
        counts: { total: 9, direct: 4, transitive: 5, dev: 3, optional: 2, skipped: 4 },
      });
      expect(res.body.upload.dependencies).toHaveLength(9);
      expect(res.body.upload.skipped).toHaveLength(4);
      const lodash = res.body.upload.dependencies.find((dep) => dep.name === 'lodash');
      expect(lodash).toMatchObject({ version: '4.17.15', direct: true });
    });

    it('stores a package.json upload as approximate with declared ranges', async () => {
      const res = await postUpload(alice.token, [
        ['packageJson', fixture('package-json-basic.json'), 'package.json'],
      ]);

      expect(res.status).toBe(201);
      expect(res.body.upload).toMatchObject({ sourceType: 'package.json', approximate: true });
      const lodash = res.body.upload.dependencies.find((dep) => dep.name === 'lodash');
      expect(lodash).toMatchObject({ version: '4.17.15', declaredRange: '^4.17.15' });
    });

    it('uses the lockfile when both files are sent', async () => {
      const res = await postUpload(alice.token, [
        ['packageJson', fixture('package-json-basic.json'), 'package.json'],
        ['packageLock', fixture('lockfile-v3-basic.json'), 'package-lock.json'],
      ]);

      expect(res.status).toBe(201);
      expect(res.body.upload.sourceType).toBe('lockfile');
    });

    it('rejects a request with no files', async () => {
      const res = await request(app)
        .post(uploadsPath())
        .set('Authorization', `Bearer ${alice.token}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
    });

    it('rejects an unexpected file field', async () => {
      const res = await postUpload(alice.token, [
        ['file', fixture('package-json-basic.json'), 'package.json'],
      ]);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_UPLOAD');
    });

    it('rejects two files in the same field', async () => {
      const res = await postUpload(alice.token, [
        ['packageLock', fixture('lockfile-v3-basic.json'), 'a.json'],
        ['packageLock', fixture('lockfile-v2-basic.json'), 'b.json'],
      ]);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_UPLOAD');
    });

    it('rejects a text field alongside the files', async () => {
      const req = request(app)
        .post(uploadsPath())
        .set('Authorization', `Bearer ${alice.token}`)
        .field('note', 'hello')
        .attach('packageJson', fixture('package-json-basic.json'), 'package.json');
      const res = await req;

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_UPLOAD');
    });

    it('returns 413 for a file over 5 MB', async () => {
      const oversized = Buffer.alloc(FIVE_MB + 1, 'a');
      const res = await postUpload(alice.token, [['packageLock', oversized, 'big.json']]);

      expect(res.status).toBe(413);
      expect(res.body.error.code).toBe('FILE_TOO_LARGE');
    });

    it('rejects invalid JSON', async () => {
      const res = await postUpload(alice.token, [
        ['packageLock', Buffer.from('{ not json'), 'package-lock.json'],
      ]);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILE');
      expect(res.body.error.message).toMatch(/not valid JSON/);
    });

    it('rejects lockfile v1 with a clear message', async () => {
      const res = await postUpload(alice.token, [
        ['packageLock', fixture('lockfile-v1.json'), 'package-lock.json'],
      ]);

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/lockfileVersion 1 is not supported/);
    });

    it('rejects a lockfile with no dependencies', async () => {
      const res = await postUpload(alice.token, [
        ['packageLock', fixture('lockfile-no-dependencies.json'), 'package-lock.json'],
      ]);

      expect(res.status).toBe(400);
      expect(res.body.error.message).toMatch(/no registry dependencies/);
    });

    it('stores nothing that the file did not contain', async () => {
      await postUpload(alice.token, [
        ['packageLock', fixture('lockfile-v1.json'), 'package-lock.json'],
      ]);

      expect(await Upload.countDocuments()).toBe(0);
    });

    it('requires a token', async () => {
      const res = await request(app)
        .post(uploadsPath())
        .attach('packageJson', fixture('package-json-basic.json'), 'package.json');

      expect(res.status).toBe(401);
    });

    it('returns 404 when another user uploads to the project', async () => {
      const res = await postUpload(bob.token, [
        ['packageLock', fixture('lockfile-v3-basic.json'), 'package-lock.json'],
      ]);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(await Upload.countDocuments()).toBe(0);
    });
  });

  describe('GET and DELETE upload routes', () => {
    async function createUpload(token = alice.token) {
      const res = await postUpload(token, [
        ['packageLock', fixture('lockfile-v3-basic.json'), 'package-lock.json'],
      ]);
      return res.body.upload;
    }

    it('lists uploads without dependency arrays, paginated', async () => {
      await createUpload();
      await createUpload();

      const res = await request(app)
        .get(`${uploadsPath()}?limit=1`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page: 1, limit: 1, total: 2 });
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).not.toHaveProperty('dependencies');
      expect(res.body.items[0]).not.toHaveProperty('skipped');
      expect(res.body.items[0].counts.total).toBe(9);
    });

    it('returns one upload with its dependencies', async () => {
      const created = await createUpload();

      const res = await request(app)
        .get(`${uploadsPath()}/${created.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(200);
      expect(res.body.upload.dependencies).toHaveLength(9);
      expect(res.body.upload.skipped).toHaveLength(4);
    });

    it('returns 404 for another user’s upload on read and delete', async () => {
      const created = await createUpload();

      const read = await request(app)
        .get(`${uploadsPath()}/${created.id}`)
        .set('Authorization', `Bearer ${bob.token}`);
      const remove = await request(app)
        .delete(`${uploadsPath()}/${created.id}`)
        .set('Authorization', `Bearer ${bob.token}`);

      expect(read.status).toBe(404);
      expect(remove.status).toBe(404);
      expect(await Upload.countDocuments({ _id: created.id })).toBe(1);
    });

    it('returns 404 for an unknown upload id', async () => {
      const res = await request(app)
        .get(`${uploadsPath()}/${MISSING_ID}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(404);
    });

    it('returns 400 for an invalid upload id', async () => {
      const res = await request(app)
        .get(`${uploadsPath()}/not-an-id`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('deletes the owner’s upload with 204', async () => {
      const created = await createUpload();

      const res = await request(app)
        .delete(`${uploadsPath()}/${created.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(204);
      expect(await Upload.findById(created.id)).toBeNull();
    });

    it('deletes a project’s uploads when the project is deleted', async () => {
      const created = await request(app)
        .post('/api/projects')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Temporary' });
      const tempPath = `/api/projects/${created.body.project.id}/uploads`;
      await postUpload(
        alice.token,
        [['packageLock', fixture('lockfile-v3-basic.json'), 'package-lock.json']],
        tempPath,
      );
      expect(await Upload.countDocuments({ project: created.body.project.id })).toBe(1);

      const res = await request(app)
        .delete(`/api/projects/${created.body.project.id}`)
        .set('Authorization', `Bearer ${alice.token}`);

      expect(res.status).toBe(204);
      expect(await Upload.countDocuments({ project: created.body.project.id })).toBe(0);
    });
  });
});
