import { Router } from 'express';

/**
 * Creates single-admin authentication routes.
 */
export function createAuthRouter({ authController, csrfGuard }) {
  const router = Router();

  router.get('/session', authController.getSession);
  router.post('/login', csrfGuard, authController.login);
  router.post('/logout', csrfGuard, authController.logout);

  return router;
}
