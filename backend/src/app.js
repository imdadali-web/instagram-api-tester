import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { hasLiveCredentials, loadConfig } from './config/env.js';
import { openDatabase } from './db/database.js';
import { createSessionRepo } from './db/sessionRepo.js';
import { createAccountRepo } from './db/accountRepo.js';
import { createHistoryRepo } from './db/historyRepo.js';
import { createMediaRepo } from './db/mediaRepo.js';
import { createScheduledPostRepo } from './db/scheduledPostRepo.js';
import { createSecretRegistry } from './utils/redactor.js';
import { createCryptoService } from './services/cryptoService.js';
import { createApiLogService } from './services/apiLogService.js';
import { createAdminAuthService } from './services/adminAuthService.js';
import { createProviderRegistry } from './providers/providerRegistry.js';
import { createInstagramProvider } from './providers/instagramProvider.js';
import { createFacebookPageProvider } from './providers/facebookPageProvider.js';
import { createStorageRegistry } from './storage/storageRegistry.js';
import { createMediaService } from './services/mediaService.js';
import { createOAuthService } from './services/oauthService.js';
import { createAccountService } from './services/accountService.js';
import { createPublishService } from './services/publishService.js';
import { createHistoryService } from './services/historyService.js';
import { createScheduledPostService } from './services/scheduledPostService.js';
import { createSchedulerWorker } from './services/schedulerWorker.js';
import { createRequireAdminAuth } from './middleware/requireAdminAuth.js';
import { createCsrfGuard } from './middleware/csrfGuard.js';
import { createMediaUploadMiddleware } from './middleware/uploadMiddleware.js';
import { createErrorMiddleware } from './middleware/errorMiddleware.js';
import { createAuthController } from './controllers/authController.js';
import { createOAuthController } from './controllers/oauthController.js';
import { createOverviewController } from './controllers/overviewController.js';
import { createAccountController } from './controllers/accountController.js';
import { createPostController } from './controllers/postController.js';
import { createMediaController } from './controllers/mediaController.js';
import { createScheduledPostController } from './controllers/scheduledPostController.js';
import { createHistoryController } from './controllers/historyController.js';
import { createLogController } from './controllers/logController.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createOAuthRouter } from './routes/oauthRoutes.js';
import { createOverviewRouter } from './routes/overviewRoutes.js';
import { createAccountRouter } from './routes/accountRoutes.js';
import { createPostRouter } from './routes/postRoutes.js';
import { createMediaRouter } from './routes/mediaRoutes.js';
import { createScheduledPostRouter } from './routes/scheduledPostRoutes.js';
import { createHistoryRouter } from './routes/historyRoutes.js';
import { createLogRouter } from './routes/logRoutes.js';

/**
 * Builds and configures the Express V2 Multi-Platform application instance.
 * Supports dependency injection (config, db, fetchImpl, storageProviders) for isolated testing.
 */
export function createApp({
  config = loadConfig(),
  db: injectedDb,
  fetchImpl = fetch,
  storageProviders = {},
  autoStartScheduler = true,
  schedulerRetryBackoffMs = 30000,
} = {}) {
  const app = express();
  const db = injectedDb || openDatabase(config.databasePath);

  const secretRegistry = createSecretRegistry([
    config.metaAccessToken,
    config.metaAppSecret,
    config.sessionSecret,
    config.tokenEncryptionKey,
    config.s3AccessKeyId,
    config.s3SecretAccessKey,
    config.cloudinaryApiKey,
    config.cloudinaryApiSecret,
    config.mediaLocalDir,
  ]);
  const getSecrets = () => secretRegistry.getSecrets();

  const sessionRepo = createSessionRepo(db);
  const accountRepo = createAccountRepo(db);
  const historyRepo = createHistoryRepo(db);
  const mediaRepo = createMediaRepo(db);
  const scheduledPostRepo = createScheduledPostRepo(db);

  const cryptoService = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
  const logService = createApiLogService({ getSecrets, historyRepo });
  const adminAuthService = createAdminAuthService({ config, sessionRepo });

  const storageRegistry = createStorageRegistry({
    config,
    fetchImpl,
    secretRegistry,
    customProviders: storageProviders,
  });
  const mediaService = createMediaService({
    config,
    mediaRepo,
    storageRegistry,
    logService,
  });

  const instagramProvider = createInstagramProvider({ config, fetchImpl, secretRegistry });
  const facebookPageProvider = createFacebookPageProvider({ config, fetchImpl, secretRegistry });
  const providerRegistry = createProviderRegistry([instagramProvider, facebookPageProvider]);

  const oauthService = createOAuthService({
    config,
    sessionRepo,
    accountRepo,
    cryptoService,
    providerRegistry,
    logService,
    fetchImpl,
    secretRegistry,
  });
  const accountService = createAccountService({
    config,
    accountRepo,
    cryptoService,
    providerRegistry,
    logService,
    secretRegistry,
  });
  const publishService = createPublishService({
    config,
    accountRepo,
    historyRepo,
    cryptoService,
    providerRegistry,
    logService,
    secretRegistry,
    mediaService,
  });
  const historyService = createHistoryService({ historyRepo });
  const schedulerWorker = createSchedulerWorker({
    config,
    scheduledPostRepo,
    publishService,
    logService,
    isDbOpen: () => db.open,
    retryBackoffMs: schedulerRetryBackoffMs,
  });
  const scheduledPostService = createScheduledPostService({
    config,
    accountRepo,
    historyRepo,
    scheduledPostRepo,
    providerRegistry,
    mediaService,
    logService,
    onTriggerRun: () => schedulerWorker.runOnce(),
  });

  // Optional V1 env-account preservation: seed IG_USER_ID + META_ACCESS_TOKEN if configured
  if (config.publishMode === 'live' && hasLiveCredentials(config) && config.tokenEncryptionKey) {
    try {
      const encrypted = cryptoService.encryptToken(config.metaAccessToken);
      accountRepo.upsertAccountWithCredential({
        workspaceId: 'default',
        platform: 'instagram',
        externalAccountId: config.igUserId,
        accountType: 'business',
        displayName: `Instagram (${config.igUserId})`,
        username: null,
        status: 'active',
        isMock: false,
        grantedScopes: [],
        credential: {
          ...encrypted,
          tokenKind: 'instagram_token',
          tokenExpiresAt: null,
        },
      });
    } catch {
      // Ignore startup seed errors; explicit API requests surface actionable errors
    }
  }

  const requireAdminAuth = createRequireAdminAuth({ adminAuthService });
  const csrfGuard = createCsrfGuard({ config });
  const mediaUploadMiddleware = createMediaUploadMiddleware({
    maxSizeBytes: config.mediaMaxSizeBytes,
    maxSizeMb: config.mediaMaxSizeMb,
  });

  const authController = createAuthController({ config, adminAuthService });
  const oauthController = createOAuthController({ config, oauthService });
  const overviewController = createOverviewController({
    config,
    accountService,
    historyService,
    providerRegistry,
    scheduledPostRepo,
  });
  const accountController = createAccountController({ accountService, providerRegistry });
  const postController = createPostController({ publishService });
  const mediaController = createMediaController({ mediaService });
  const scheduledPostController = createScheduledPostController({ scheduledPostService });
  const historyController = createHistoryController({ historyService });
  const logController = createLogController({ logService });

  app.use(
    cors({
      origin: config.frontendOrigin,
      credentials: true,
    })
  );
  app.use(cookieParser(config.sessionSecret));
  app.use(express.json());

  app.use('/api/health', createHealthRouter({ config }));
  app.use('/api/auth', createAuthRouter({ authController, csrfGuard }));
  app.use('/api/oauth', createOAuthRouter({ oauthController, requireAdminAuth, csrfGuard }));
  app.use('/api/overview', createOverviewRouter({ overviewController, requireAdminAuth }));
  app.use('/api/providers', requireAdminAuth, accountController.listProviders);
  app.use('/api/accounts', createAccountRouter({ accountController, requireAdminAuth, csrfGuard }));
  app.use('/api/media', createMediaRouter({ mediaController, mediaUploadMiddleware, requireAdminAuth, csrfGuard }));
  app.use('/api/posts', createPostRouter({ postController, requireAdminAuth, csrfGuard }));
  app.use(
    '/api/scheduled-posts',
    createScheduledPostRouter({ scheduledPostController, requireAdminAuth, csrfGuard })
  );
  app.use('/api/history', createHistoryRouter({ historyController, requireAdminAuth }));
  app.use('/api/logs', createLogRouter({ logController, requireAdminAuth, csrfGuard }));

  // Best-effort startup cleanup for abandoned temporary uploads past TTL
  mediaService.cleanupStaleTemporaryMedia().catch(() => {});
  if (autoStartScheduler) {
    schedulerWorker.start();
  }

  app.locals.config = config;
  app.locals.db = db;
  app.locals.providerRegistry = providerRegistry;
  app.locals.logService = logService;
  app.locals.mediaService = mediaService;
  app.locals.scheduledPostRepo = scheduledPostRepo;
  app.locals.scheduledPostService = scheduledPostService;
  app.locals.schedulerWorker = schedulerWorker;
  app.locals.stopScheduler = () => schedulerWorker.stop();

  app.use(createErrorMiddleware({ getSecrets }));

  return app;
}
