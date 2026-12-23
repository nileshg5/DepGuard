import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const REQUIRED = ['PORT', 'CLIENT_URL', 'MONGODB_URI'];

export function loadEnv(source = process.env) {
  const missing = REQUIRED.filter((name) => !source[name]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const port = Number(source.PORT);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('PORT must be a positive integer');
  }

  return {
    port,
    clientUrl: source.CLIENT_URL,
    mongodbUri: source.MONGODB_URI,
  };
}
