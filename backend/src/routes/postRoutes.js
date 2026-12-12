import { Router } from 'express';
import { uploadImageMiddleware } from '../middleware/uploadMiddleware.js';
import { validatePublishInput } from '../middleware/validatePublishInput.js';

/**
 * Creates Express routes for multi-platform publishing with strict auth/CSRF/upload ordering.
 */
export function createPostRouter({ postController, requireAdminAuth, csrfGuard }) {
  const router = Router();

  router.post(
    '/publish',
    requireAdminAuth,
    csrfGuard,
    uploadImageMiddleware,
    validatePublishInput,
    postController.publishPost
  );

  return router;
}
