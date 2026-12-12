import { Router } from 'express';

/**
 * Creates Express routes for /api/media/* with admin authentication and CSRF guards.
 */
export function createMediaRouter({ mediaController, mediaUploadMiddleware, requireAdminAuth, csrfGuard }) {
  const router = Router();

  router.get('/config', requireAdminAuth, mediaController.getConfig);
  router.post('/upload', requireAdminAuth, csrfGuard, mediaUploadMiddleware, mediaController.uploadMedia);
  router.get('/:id/content', requireAdminAuth, mediaController.getMediaContent);
  router.delete('/:id', requireAdminAuth, csrfGuard, mediaController.deleteMedia);

  return router;
}
