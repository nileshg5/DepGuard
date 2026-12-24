import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import healthRoutes from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createProjectRouter } from './routes/project.routes.js';
import { createUploadRouter } from './routes/upload.routes.js';
import {
  createFindingTriageRouter,
  createProjectScanRouter,
  createScanUploadRouter,
} from './routes/scan.routes.js';
import { createCompareRouter } from './routes/compare.routes.js';
import { createHistoryRouter } from './routes/history.routes.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const JSON_BODY_LIMIT = '100kb';

// scan: optional { fetchImpl, config } so tests can replace the external services and limits.
export function createApp({ clientUrl, jwtSecret, jwtExpiresIn, rateLimits, scan }) {
  const app = express();

  app.use(morgan('dev'));
  app.use(helmet());
  app.use(cors({ origin: clientUrl }));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use('/api', healthRoutes);
  app.use('/api/auth', createAuthRouter({ jwtSecret, jwtExpiresIn, rateLimits }));
  // Scan routes come before the upload and project routers, which apply auth to their whole prefix.
  const scanOptions = { fetchImpl: scan?.fetchImpl, config: scan?.config };
  app.use(
    '/api/projects/:projectId/uploads/:uploadId/scans',
    createScanUploadRouter({ jwtSecret, scanOptions, scanLimit: rateLimits?.scan }),
  );
  app.use('/api/projects/:projectId/findings', createFindingTriageRouter({ jwtSecret }));
  app.use('/api/projects/:projectId/uploads', createUploadRouter({ jwtSecret }));
  app.use('/api/projects/:projectId/scans', createProjectScanRouter({ jwtSecret }));
  app.use('/api/projects/:projectId/history', createHistoryRouter({ jwtSecret }));
  app.use('/api/projects/:projectId/compare', createCompareRouter({ jwtSecret }));
  app.use('/api/projects', createProjectRouter({ jwtSecret }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
