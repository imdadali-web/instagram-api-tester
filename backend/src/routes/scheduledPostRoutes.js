import { Router } from 'express';

/**
 * Creates Express routes for /api/scheduled-posts behind admin auth and CSRF protection.
 */
export function createScheduledPostRouter({ scheduledPostController, requireAdminAuth, csrfGuard }) {
  const router = Router();

  router.use(requireAdminAuth);

  router.get('/', scheduledPostController.list);
  router.get('/:id', scheduledPostController.detail);
  router.post('/', csrfGuard, scheduledPostController.create);
  router.patch('/:id', csrfGuard, scheduledPostController.update);
  router.post('/:id/cancel', csrfGuard, scheduledPostController.cancel);
  router.post('/:id/retry', csrfGuard, scheduledPostController.retry);

  return router;
}
