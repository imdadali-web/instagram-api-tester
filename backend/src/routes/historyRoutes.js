import { Router } from 'express';

/**
 * Creates strictly read-only Express routes for Publishing History.
 */
export function createHistoryRouter({ historyController, requireAdminAuth }) {
  const router = Router();

  router.use(requireAdminAuth);
  router.get('/', historyController.listHistory);
  router.get('/:id', historyController.getHistoryDetail);

  return router;
}
