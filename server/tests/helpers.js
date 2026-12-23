import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';

export const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

export const APP_CONFIG = {
  clientUrl: 'http://localhost:5173',
  jwtSecret: JWT_SECRET,
  jwtExpiresIn: '1h',
};

export const HIGH_RATE_LIMITS = {
  register: { windowMs: 60_000, limit: 10_000 },
  login: { windowMs: 60_000, limit: 10_000 },
};

export async function startMongo() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  return mongod;
}

export async function stopMongo(mongod) {
  await mongoose.disconnect();
  await mongod.stop();
}

export async function clearCollections() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((collection) => collection.deleteMany({})));
}

export async function registerUser(app, { name = 'Test User', email, password } = {}) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: password ?? 'correct-horse-battery' });
  return res;
}
