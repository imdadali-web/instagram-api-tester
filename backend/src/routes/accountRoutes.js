import { Router } from 'express';

/**
 * Creates Express routes for connected account management.
 */
export function createAccountRouter({ accountController, requireAdminAuth, csrfGuard }) {
  const router = Router();

  router.use(requireAdminAuth);
  router.get('/', accountController.listAccounts);
  router.get('/:id/verify', accountController.verifyAccount);
  router.post('/:id/disconnect', csrfGuard, accountController.disconnectAccount);

  return router;
}
