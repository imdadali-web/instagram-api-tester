import { Router } from 'express';

/**
 * Creates protected Express routes for reading and clearing operation logs.
 */
export function createLogRouter({ logController, requireAdminAuth, csrfGuard }) {
  const router = Router();

  router.use(requireAdminAuth);
  router.get('/', logController.getLogs);
  router.delete('/', csrfGuard, logController.clearLogs);

  return router;
}
