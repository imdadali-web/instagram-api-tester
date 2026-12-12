import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../middleware/errorMiddleware.js';

function buildSubmissionKey({ workspaceId, accountId, postType, mediaId, imageUrl, imageFile, caption }) {
  const fileSig = imageFile?.buffer
    ? createHash('sha256').update(imageFile.buffer).digest('hex')
    : '';
  return JSON.stringify([
    workspaceId,
    accountId,
    postType,
    mediaId || '',
    imageUrl || '',
    fileSig,
    caption || '',
  ]);
}

function sanitizeFilename(filename) {
  if (typeof filename !== 'string' || !filename.trim()) {
    return 'upload.bin';
  }
  return path.basename(filename).replace(/[^\w.\-]/g, '_').slice(0, 120);
}

function isExpired(tokenExpiresAt) {
  if (!tokenExpiresAt) {
    return false;
  }
  const ts = Date.parse(tokenExpiresAt);
  return Number.isFinite(ts) && ts <= Date.now();
}

/**
 * Coordinates account ownership validation, provider-specific validation,
 * in-memory token decryption, publishing execution, and history persistence.
 */
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

export function createPublishService({
  config,
  accountRepo,
  historyRepo,
  cryptoService,
  providerRegistry,
  logService,
  secretRegistry,
  mediaService = null,
}) {
  const inFlightSubmissions = new Set();
  const inFlightIdempotencyKeys = new Set();
  const completedIdempotencyKeys = new Map();
  const recentSubmissions = new Map();

  function pruneExpiredCaches(now = Date.now()) {
    for (const [key, expiresAt] of completedIdempotencyKeys.entries()) {
      if (expiresAt <= now) {
        completedIdempotencyKeys.delete(key);
      }
    }
    for (const [key, expiresAt] of recentSubmissions.entries()) {
      if (expiresAt <= now) {
        recentSubmissions.delete(key);
      }
    }
  }

  async function publishToAccount({ workspaceId = 'default', accountId, rawPayload }) {
    if (!accountId || typeof accountId !== 'string') {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Target connected account (accountId) is required.',
        failedStage: 'validation',
      });
    }

    const record = accountRepo.getAccountWithCredential(accountId.trim(), workspaceId);
    if (!record) {
      throw new AppError({
        statusCode: 404,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Selected account was not found in this workspace.',
        failedStage: 'auth',
      });
    }

    const { account, credential } = record;
    if (account.status !== 'active' || !credential) {
      throw new AppError({
        statusCode: 400,
        code: 'ACCOUNT_NOT_ACTIVE',
        message: `Cannot publish: account "${account.displayName}" is ${account.status}.`,
        failedStage: 'auth',
      });
    }

    if (config.publishMode === 'live' && account.isMock) {
      throw new AppError({
        statusCode: 400,
        code: 'MOCK_ACCOUNT_IN_LIVE_MODE',
        message: 'Cannot publish to a simulated Mock account while the server is in Live Mode.',
        failedStage: 'auth',
      });
    }

    const provider = providerRegistry.get(account.platform);
    const validation = provider.validatePost(rawPayload);
    if (!validation.valid) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: validation.errors.join(' '),
        failedStage: 'validation',
      });
    }

    const effectiveMode = config.publishMode === 'mock' || account.isMock ? 'mock' : 'live';
    const validated = validation.value;

    let mediaContext = null;
    if (validated.mediaId) {
      if (!mediaService) {
        throw new AppError({
          statusCode: 500,
          code: 'STORAGE_ERROR',
          message: 'Media service is unavailable.',
          failedStage: 'validation',
        });
      }
      mediaContext = await mediaService.resolveMediaForPublish({
        mediaId: validated.mediaId,
        workspaceId,
      });

      if (mediaContext.media.status === 'published') {
        throw new AppError({
          statusCode: 409,
          code: 'DUPLICATE_SUBMISSION',
          message: 'This uploaded media has already been published. Upload a new image to create another post.',
          failedStage: 'validation',
        });
      }
    }

    const postType = mediaContext?.media || validated.imageFile
      ? 'image_upload'
      : validated.imageUrl
      ? 'image_url'
      : 'text';
    const mediaReference = mediaContext?.media
      ? mediaContext.media.publicUrl || `upload:${sanitizeFilename(mediaContext.media.originalFilename)}`
      : validated.imageFile
      ? `upload:${sanitizeFilename(validated.imageFile.originalname)}`
      : validated.imageUrl || null;
    const mediaId = mediaContext?.media?.id || null;
    const accountLabel = account.username
      ? `${account.displayName} (@${account.username})`
      : account.displayName;

    if (effectiveMode === 'live' && isExpired(credential.tokenExpiresAt)) {
      const expiredMsg = 'Access token has expired. Reconnect the account before publishing.';
      accountRepo.updateAccountStatus(account.id, workspaceId, {
        status: 'expired',
        lastError: expiredMsg,
      });
      const historyRecord = historyRepo.createHistoryRecord({
        workspaceId,
        accountId: account.id,
        platform: account.platform,
        accountLabel,
        postType,
        caption: validated.caption || '',
        mediaReference,
        mediaId,
        mode: effectiveMode,
        isMock: false,
        status: 'failed',
        failedStage: 'auth',
        errorMessage: expiredMsg,
      });
      throw new AppError({
        statusCode: 401,
        code: 'TOKEN_EXPIRED',
        message: expiredMsg,
        failedStage: 'auth',
        logs: [
          logService.addLog({
            historyId: historyRecord.id,
            platform: account.platform,
            mode: 'live',
            operation: 'Token Expiry Check',
            method: 'POST',
            endpoint: '/api/posts/publish',
            httpStatus: 401,
            outcome: 'error',
            message: expiredMsg,
          }),
        ],
      });
    }

    const accessToken = cryptoService.decryptToken(credential);
    secretRegistry?.register(accessToken);

    const idempotencyKey =
      typeof rawPayload?.idempotencyKey === 'string' && rawPayload.idempotencyKey.trim()
        ? `${workspaceId}::${rawPayload.idempotencyKey.trim()}`
        : null;
    const dedupeWindowMs = Math.max(0, Number(config.publishDedupeWindowMs ?? 5000));
    const now = Date.now();
    pruneExpiredCaches(now);

    const historyId = randomUUID();
    const submissionKey = buildSubmissionKey({
      workspaceId,
      accountId: account.id,
      postType,
      mediaId,
      imageUrl: validated.imageUrl,
      imageFile: validated.imageFile,
      caption: validated.caption,
    });

    if (
      inFlightSubmissions.has(submissionKey) ||
      (idempotencyKey && inFlightIdempotencyKeys.has(idempotencyKey))
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'DUPLICATE_SUBMISSION',
        message: 'A matching publish request is already in progress. Wait for it to finish before retrying.',
        failedStage: 'validation',
      });
    }

    if (
      (idempotencyKey && completedIdempotencyKeys.has(idempotencyKey)) ||
      (dedupeWindowMs > 0 && recentSubmissions.has(submissionKey))
    ) {
      throw new AppError({
        statusCode: 409,
        code: 'DUPLICATE_SUBMISSION',
        message: 'Duplicate publish retry blocked because an identical post was just published.',
        failedStage: 'validation',
      });
    }

    inFlightSubmissions.add(submissionKey);
    if (idempotencyKey) {
      inFlightIdempotencyKeys.add(idempotencyKey);
    }

    try {
      const { result, logs } = await provider.publishPost({
        account,
        accessToken,
        payload: validated,
        mode: effectiveMode,
        logService,
        historyId: null,
        mediaContext,
      });

      if (idempotencyKey) {
        completedIdempotencyKeys.set(idempotencyKey, Date.now() + IDEMPOTENCY_TTL_MS);
      }
      if (dedupeWindowMs > 0) {
        recentSubmissions.set(submissionKey, Date.now() + dedupeWindowMs);
      }

      if (mediaId && mediaService) {
        mediaService.markMediaPublished({ mediaId, workspaceId });
      }

      const historyRecord = historyRepo.createHistoryRecord({
        id: historyId,
        workspaceId,
        accountId: account.id,
        platform: account.platform,
        accountLabel,
        postType,
        caption: validated.caption || '',
        mediaReference,
        mediaId,
        mode: result.mode,
        isMock: result.isMock,
        status: 'success',
        creationId: result.creationId,
        publishedMediaId: result.publishedMediaId,
        failedStage: null,
        errorMessage: null,
      });

      historyRepo.linkLogsToHistory(
        logs.map((l) => l.id),
        historyRecord.id
      );

      return { historyRecord, result, logs };
    } catch (err) {
      if (err.isTokenAuthError) {
        accountRepo.updateAccountStatus(account.id, workspaceId, {
          status: 'expired',
          lastError: err.message,
        });
      }

      const historyRecord = historyRepo.createHistoryRecord({
        id: historyId,
        workspaceId,
        accountId: account.id,
        platform: account.platform,
        accountLabel,
        postType,
        caption: validated.caption || '',
        mediaReference,
        mediaId,
        mode: effectiveMode,
        isMock: effectiveMode === 'mock',
        status: 'failed',
        creationId: err.creationId || null,
        publishedMediaId: null,
        failedStage: err.failedStage || 'provider_publish',
        errorMessage: err.message,
      });

      if (Array.isArray(err.logs) && err.logs.length > 0) {
        historyRepo.linkLogsToHistory(
          err.logs.map((l) => l.id),
          historyRecord.id
        );
      }

      err.historyRecord = historyRecord;
      throw err;
    } finally {
      inFlightSubmissions.delete(submissionKey);
      if (idempotencyKey) {
        inFlightIdempotencyKeys.delete(idempotencyKey);
      }
    }
  }

  return { publishToAccount };
}
