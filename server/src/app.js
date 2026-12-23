import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import healthRoutes from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createProjectRouter } from './routes/project.routes.js';
import { createUploadRouter } from './routes/upload.routes.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const JSON_BODY_LIMIT = '100kb';

export function createApp({ clientUrl, jwtSecret, jwtExpiresIn, rateLimits }) {
  const app = express();

  app.use(morgan('dev'));
  app.use(helmet());
  app.use(cors({ origin: clientUrl }));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use('/api', healthRoutes);
  app.use('/api/auth', createAuthRouter({ jwtSecret, jwtExpiresIn, rateLimits }));
  app.use('/api/projects/:projectId/uploads', createUploadRouter({ jwtSecret }));
  app.use('/api/projects', createProjectRouter({ jwtSecret }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
