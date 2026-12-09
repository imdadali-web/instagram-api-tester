import express from 'express';
import cors from 'cors';
import { loadConfig } from './config/env.js';
import { createApiLogService } from './services/apiLogService.js';
import { createInstagramService } from './services/instagramService.js';
import { createAccountController } from './controllers/accountController.js';
import { createLogController } from './controllers/logController.js';
import { createPostController } from './controllers/postController.js';
import { createAccountRouter } from './routes/accountRoutes.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createLogRouter } from './routes/logRoutes.js';
import { createPostRouter } from './routes/postRoutes.js';
import { createErrorMiddleware } from './middleware/errorMiddleware.js';

/**
 * Builds and configures the Express application instance.
 * Supports dependency injection for isolated unit and integration testing.
 */
export function createApp({ config = loadConfig(), logService, fetchImpl = fetch } = {}) {
  const app = express();
  const getSecrets = () => (config.metaAccessToken ? [config.metaAccessToken] : []);
  const logs = logService || createApiLogService({ getSecrets });
  const instagramService = createInstagramService({ config, logService: logs, fetchImpl });
  const accountController = createAccountController({ instagramService });
  const logController = createLogController({ logService: logs });
  const postController = createPostController({ instagramService });

  app.use(
    cors({
      origin: config.frontendOrigin,
      credentials: true,
    })
  );
  app.use(express.json());

  app.use('/api/health', createHealthRouter({ config }));
  app.use('/api/account', createAccountRouter({ accountController }));
  app.use('/api/logs', createLogRouter({ logController }));
  app.use('/api/posts', createPostRouter({ postController }));

  app.locals.config = config;
  app.locals.logService = logs;

  app.use(createErrorMiddleware({ getSecrets }));

  return app;
}

const app = createApp();
export default app;
