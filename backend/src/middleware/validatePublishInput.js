import { AppError } from './errorMiddleware.js';

/**
 * Ensures basic publishing payload shape (accountId + body) after multipart parsing.
 */
export function validatePublishInput(req, _res, next) {
  const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
  if (!accountId) {
    return next(
      new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Target connected account (accountId) is required.',
        failedStage: 'validation',
      })
    );
  }

  const mediaId = typeof req.body?.mediaId === 'string' ? req.body.mediaId.trim() : '';
  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
  const imageFile = req.file || null;

  const activeMediaSources = [Boolean(mediaId), Boolean(imageUrl.trim()), Boolean(imageFile)].filter(Boolean).length;
  if (activeMediaSources > 1) {
    return next(
      new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Provide only one media source per post (mediaId, imageUrl, or imageFile).',
        failedStage: 'validation',
      })
    );
  }

  const rawIdempotency = req.get('idempotency-key') || req.body?.idempotencyKey;
  const idempotencyKey =
    typeof rawIdempotency === 'string' && rawIdempotency.trim()
      ? rawIdempotency.trim().slice(0, 128)
      : null;

  req.publishInput = {
    accountId,
    rawPayload: {
      mediaId: mediaId || null,
      imageUrl: req.body?.imageUrl,
      caption: req.body?.caption,
      imageFile,
      idempotencyKey,
    },
  };

  return next();
}
