import { Router } from 'express';

/**
 * Creates the health check router returning non-sensitive liveness and operating mode.
 */
export function createHealthRouter({ config }) {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({
      success: true,
      data: {
        status: 'ok',
        mode: config.publishMode,
        metaOauthEnabled: Boolean(config.metaOauthEnabled),
        timestamp: new Date().toISOString(),
      },
    });
  });

  return router;
}
