import dotenv from 'dotenv';
import { DEFAULT_GROQ_MODEL } from './ai.config.js';

dotenv.config({ quiet: true });

const REQUIRED = ['PORT', 'CLIENT_URL', 'MONGODB_URI', 'JWT_SECRET', 'JWT_EXPIRES_IN'];
const JWT_SECRET_MIN_LENGTH = 32;

export { DEFAULT_GROQ_MODEL };

export function loadEnv(source = process.env) {
  const missing = REQUIRED.filter((name) => !source[name]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const port = Number(source.PORT);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('PORT must be a positive integer');
  }

  if (source.JWT_SECRET.length < JWT_SECRET_MIN_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${JWT_SECRET_MIN_LENGTH} characters`);
  }

  // Optional: without a key the AI explainer reports "not configured" and the rest runs normally.
  const groqKey = source.GROQ_API_KEY?.trim() || null;

  return {
    port,
    clientUrl: source.CLIENT_URL,
    mongodbUri: source.MONGODB_URI,
    jwtSecret: source.JWT_SECRET,
    jwtExpiresIn: source.JWT_EXPIRES_IN,
    groq: {
      apiKey: groqKey,
      model: source.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL,
    },
  };
}
