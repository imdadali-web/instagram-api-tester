import { Router } from 'express';

/**
 * Creates Meta OAuth and Mock Connect Express routes.
 */
export function createOAuthRouter({ oauthController, requireAdminAuth, csrfGuard }) {
  const router = Router();

  router.get('/meta/start', requireAdminAuth, oauthController.startMetaOAuth);
  router.get('/meta/callback', requireAdminAuth, oauthController.handleMetaCallback);
  router.post('/mock/connect', requireAdminAuth, csrfGuard, oauthController.mockConnect);

  return router;
}
