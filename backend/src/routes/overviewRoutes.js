import { Router } from 'express';

/**
 * Creates Express routes for the workspace overview summary.
 */
export function createOverviewRouter({ overviewController, requireAdminAuth }) {
  const router = Router();
  router.get('/', requireAdminAuth, overviewController.getOverview);
  return router;
}
