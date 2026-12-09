import { Router } from 'express';

/**
 * Creates Express routes for reading and clearing transient session logs.
 */
export function createLogRouter({ logController }) {
  const router = Router();

  router.get('/', logController.getLogs);
  router.delete('/', logController.clearLogs);

  return router;
}
