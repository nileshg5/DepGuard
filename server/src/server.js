import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { connectDb } from './config/db.js';

const env = loadEnv();

try {
  await connectDb(env.mongodbUri);
  console.log('MongoDB connected');
} catch (err) {
  console.error('MongoDB connection failed:', err.message);
  process.exit(1);
}

const app = createApp({
  clientUrl: env.clientUrl,
  jwtSecret: env.jwtSecret,
  jwtExpiresIn: env.jwtExpiresIn,
});

app.listen(env.port, () => {
  console.log(`DepGuard server listening on port ${env.port}`);
});
