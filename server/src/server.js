import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { connectDb } from './config/db.js';
import { failStaleScans } from './services/scan/scan.cleanup.js';

const env = loadEnv();

try {
  await connectDb(env.mongodbUri);
  console.log('MongoDB connected');
  const staleCount = await failStaleScans();
  if (staleCount > 0) console.log(`Marked ${staleCount} stale scan(s) as failed`);
} catch (err) {
  console.error('MongoDB connection failed:', err.message);
  process.exit(1);
}

const app = createApp({
  clientUrl: env.clientUrl,
  jwtSecret: env.jwtSecret,
  jwtExpiresIn: env.jwtExpiresIn,
  groq: env.groq,
});

// Behind a hosting proxy (Render, for example) set TRUST_PROXY=1, so that rate limits
// count each visitor's IP address and not the proxy's.
const trustProxy = Number(process.env.TRUST_PROXY ?? 0);
if (Number.isInteger(trustProxy) && trustProxy > 0) app.set('trust proxy', trustProxy);

app.listen(env.port, () => {
  console.log(`DepGuard server listening on port ${env.port}`);
});
