import { validatePublishPayload } from '../utils/validators.js';
import { AppError } from './errorMiddleware.js';

/**
 * Validates incoming publish request payloads before invoking publishing services.
 */
export function validatePublishInput(req, _res, next) {
  const { valid, errors, value } = validatePublishPayload(req.body);
  if (!valid) {
    return next(
      new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: errors.join(' '),
        failedStage: 'validation',
      })
    );
  }

  req.validatedPublish = value;
  return next();
}
