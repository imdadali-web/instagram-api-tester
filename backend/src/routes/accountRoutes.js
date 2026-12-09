import { Router } from 'express';

/**
 * Creates Express routes for account readiness queries.
 */
export function createAccountRouter({ accountController }) {
  const router = Router();

  router.get('/', accountController.getAccount);

  return router;
}
