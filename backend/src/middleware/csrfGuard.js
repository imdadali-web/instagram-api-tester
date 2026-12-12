import { AppError } from './errorMiddleware.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Validates Origin allowlist and custom X-Requested-With header on state-changing routes.
 */
export function createCsrfGuard({ config }) {
  const allowedOrigin = new URL(config.frontendOrigin).origin;

  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const origin = req.get('origin');
    if (origin && origin !== allowedOrigin) {
      return next(
        new AppError({
          statusCode: 403,
          code: 'CSRF_ORIGIN_MISMATCH',
          message: 'Cross-origin request blocked by CSRF protection.',
        })
      );
    }

    const requestedWith = req.get('x-requested-with');
    if (requestedWith !== 'XMLHttpRequest') {
      return next(
        new AppError({
          statusCode: 403,
          code: 'CSRF_HEADER_MISSING',
          message: 'Missing required X-Requested-With header.',
        })
      );
    }

    return next();
  };
}
