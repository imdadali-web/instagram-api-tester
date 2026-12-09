import { Router } from 'express';
import { validatePublishInput } from '../middleware/validatePublishInput.js';

/**
 * Creates Express routes for image publishing operations.
 */
export function createPostRouter({ postController }) {
  const router = Router();

  router.post('/publish', validatePublishInput, postController.publishPost);

  return router;
}
