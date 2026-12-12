import { SESSION_COOKIE_NAME } from '../controllers/authController.js';
import { AppError } from './errorMiddleware.js';

/**
 * Ensures the request carries a valid signed admin session cookie.
 */
export function createRequireAdminAuth({ adminAuthService }) {
  return (req, _res, next) => {
    const sessionId = req.signedCookies?.[SESSION_COOKIE_NAME];
    const session = adminAuthService.validateSession(sessionId);
    if (!session) {
      return next(
        new AppError({
          statusCode: 401,
          code: 'UNAUTHENTICATED',
          message: 'Admin sign-in is required to access this workspace.',
        })
      );
    }

    req.adminSession = session;
    return next();
  };
}
