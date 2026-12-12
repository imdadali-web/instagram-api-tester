import { AppError } from '../middleware/errorMiddleware.js';
import { isPublicHttpsOrigin } from '../config/env.js';
import { requestJson } from '../utils/httpClient.js';
import { formatReconnectMessage, isMetaTokenAuthError } from '../utils/metaAuthErrors.js';
import { redactText } from '../utils/redactor.js';
import { validatePublishPayload } from '../utils/validators.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Instagram Professional (Business / Creator) publishing provider.
 * Implements 3-stage container create -> container status polling -> media_publish and Mock Mode.
 */
export function createInstagramProvider({
  config,
  fetchImpl = fetch,
  secretRegistry,
  sleepFn = defaultSleep,
}) {
  const metadata = Object.freeze({
    id: 'instagram',
    displayName: 'Instagram Professional',
    capabilities: Object.freeze({
      supportsTextOnly: false,
      supportsImageUrl: true,
      supportsImageUpload: true,
      supportsEdit: false,
      supportsDelete: false,
      maxCaptionLength: 2200,
    }),
  });

  function validatePost(payload) {
    return validatePublishPayload(payload);
  }

  async function checkConnection({ account, accessToken }) {
    if (account.isMock || config.publishMode === 'mock') {
      return {
        valid: true,
        status: 'active',
        displayName: account.displayName,
        username: account.username,
        httpStatus: 200,
        message: 'Mock Instagram Professional account is active.',
      };
    }

    secretRegistry?.register(accessToken);
    const encodedId = encodeURIComponent(account.externalAccountId);
    const url = `${config.metaApiBaseUrl}/${encodedId}?fields=id,username`;
    const res = await requestJson(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets: secretRegistry?.getSecrets() || [accessToken],
    });

    if (!res.ok || !res.data?.id) {
      const tokenInvalid = isMetaTokenAuthError(res);
      return {
        valid: false,
        status: tokenInvalid ? 'expired' : 'error',
        httpStatus: res.status,
        message: tokenInvalid
          ? formatReconnectMessage(res.errorMessage, 'Instagram access token is invalid or expired.')
          : res.errorMessage || 'Failed to verify Instagram account connection.',
      };
    }

    return {
      valid: true,
      status: 'active',
      displayName: account.displayName,
      username: res.data.username || account.username,
      httpStatus: res.status,
      message: `Verified Instagram Professional account @${res.data.username || res.data.id}`,
    };
  }

  async function publishPost({ account, accessToken, payload, mode, logService, historyId, mediaContext = null }) {
    const mediaLabel = mediaContext?.media
      ? mediaContext.media.publicUrl || `upload:${mediaContext.media.originalFilename}`
      : payload.imageUrl;

    if (mode === 'mock' || account.isMock) {
      const stamp = Date.now();
      const creationId = `mock_ig_creation_${stamp}`;
      const publishedMediaId = `mock_ig_media_${stamp}`;

      const log1 = logService.addLog({
        historyId,
        platform: 'instagram',
        mode: 'mock',
        operation: 'Create Media Container (Mock)',
        method: 'POST',
        endpoint: '/{ig_user_id}/media',
        httpStatus: 200,
        outcome: 'success',
        message: `Simulated container created for ${mediaLabel} (creation_id: ${creationId})`,
      });

      const log2 = logService.addLog({
        historyId,
        platform: 'instagram',
        mode: 'mock',
        operation: 'Publish Media Container (Mock)',
        method: 'POST',
        endpoint: '/{ig_user_id}/media_publish',
        httpStatus: 200,
        outcome: 'success',
        message: `Simulated Instagram media published (media_id: ${publishedMediaId})`,
      });

      return {
        result: {
          mode: 'mock',
          isMock: true,
          published: true,
          creationId,
          publishedMediaId,
          failedStage: null,
        },
        logs: [log1, log2],
      };
    }

    let targetImageUrl = payload.imageUrl;
    if (mediaContext?.media) {
      if (!mediaContext.media.isPublicHttps || !isPublicHttpsOrigin(mediaContext.media.publicUrl)) {
        const blockMsg =
          'Live Instagram publishing with uploaded images requires public HTTPS media storage (configure S3, Cloudinary, or a public HTTPS MEDIA_PUBLIC_BASE_URL).';
        const logBlocked = logService.addLog({
          historyId,
          platform: 'instagram',
          mode: 'live',
          operation: 'Validate Public HTTPS Media Storage',
          method: 'POST',
          endpoint: '/{ig_user_id}/media',
          httpStatus: 400,
          outcome: 'error',
          message: blockMsg,
        });
        throw new AppError({
          statusCode: 400,
          code: 'PUBLIC_HTTPS_STORAGE_REQUIRED',
          message: blockMsg,
          failedStage: 'validation',
          logs: [logBlocked],
        });
      }
      targetImageUrl = mediaContext.media.publicUrl;
    }

    secretRegistry?.register(accessToken);
    const secrets = secretRegistry?.getSecrets() || [accessToken];
    const encodedUserId = encodeURIComponent(account.externalAccountId);

    // Stage 1: Create media container
    const createUrl = `${config.metaApiBaseUrl}/${encodedUserId}/media`;
    const createParams = new URLSearchParams({ image_url: targetImageUrl });
    if (payload.caption) {
      createParams.set('caption', payload.caption);
    }

    const step1 = await requestJson(createUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: createParams.toString(),
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets,
    });

    const creationId = step1.data?.id ? String(step1.data.id) : null;
    if (!step1.ok || !creationId) {
      const tokenInvalid = isMetaTokenAuthError(step1);
      const errMsg = tokenInvalid
        ? formatReconnectMessage(step1.errorMessage, 'Instagram access token is invalid or expired.')
        : step1.errorMessage || 'Failed to create Instagram media container.';

      const log1 = logService.addLog({
        historyId,
        platform: 'instagram',
        mode: 'live',
        operation: 'Create Media Container',
        method: 'POST',
        endpoint: '/{ig_user_id}/media',
        httpStatus: step1.status,
        outcome: 'error',
        message: errMsg,
      });

      const err = new AppError({
        statusCode: tokenInvalid ? 401 : step1.isTimeout ? 504 : 502,
        code: tokenInvalid ? 'TOKEN_EXPIRED' : 'MEDIA_CREATE_FAILED',
        message: errMsg,
        failedStage: 'create_container',
        logs: [log1],
      });
      err.isTokenAuthError = tokenInvalid;
      throw err;
    }

    const log1 = logService.addLog({
      historyId,
      platform: 'instagram',
      mode: 'live',
      operation: 'Create Media Container',
      method: 'POST',
      endpoint: '/{ig_user_id}/media',
      httpStatus: step1.status,
      outcome: 'success',
      message: `Media container created (creation_id: ${creationId})`,
    });

    // Stage 2: Poll media container status until FINISHED (bounded interval & timeout)
    const intervalMs = Math.max(1, Number(config.igContainerPollIntervalMs) || 2000);
    const timeoutMs = Math.max(intervalMs, Number(config.igContainerPollTimeoutMs) || 60000);
    const deadline = Date.now() + timeoutMs;
    const maxAttempts = Math.max(1, Math.ceil(timeoutMs / intervalMs) + 1);
    const statusUrl = `${config.metaApiBaseUrl}/${encodeURIComponent(creationId)}?fields=status_code`;

    let statusLog = null;
    let attempts = 0;

    while (attempts < maxAttempts) {
      attempts += 1;
      const statusRes = await requestJson(statusUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        timeoutMs: config.requestTimeoutMs,
        fetchImpl,
        secrets,
      });

      if (!statusRes.ok) {
        const tokenInvalid = isMetaTokenAuthError(statusRes);
        const errMsg = tokenInvalid
          ? formatReconnectMessage(statusRes.errorMessage, 'Instagram access token is invalid or expired.')
          : statusRes.errorMessage || `Failed to inspect media container (${creationId}) status.`;

        const errLog = logService.addLog({
          historyId,
          platform: 'instagram',
          mode: 'live',
          operation: 'Check Media Container Status',
          method: 'GET',
          endpoint: '/{creation_id}?fields=status_code',
          httpStatus: statusRes.status,
          outcome: 'error',
          message: errMsg,
        });

        const err = new AppError({
          statusCode: tokenInvalid ? 401 : statusRes.isTimeout ? 504 : 502,
          code: tokenInvalid ? 'TOKEN_EXPIRED' : 'MEDIA_CONTAINER_STATUS_FAILED',
          message: errMsg,
          failedStage: 'check_container_status',
          logs: [log1, errLog],
        });
        err.creationId = creationId;
        err.isTokenAuthError = tokenInvalid;
        throw err;
      }

      const containerStatus = String(statusRes.data?.status_code || '')
        .trim()
        .toUpperCase();

      if (containerStatus === 'FINISHED') {
        statusLog = logService.addLog({
          historyId,
          platform: 'instagram',
          mode: 'live',
          operation: 'Check Media Container Status',
          method: 'GET',
          endpoint: '/{creation_id}?fields=status_code',
          httpStatus: statusRes.status,
          outcome: 'success',
          message: `Media container ready (creation_id: ${creationId}, status_code: FINISHED, attempts: ${attempts})`,
        });
        break;
      }

      if (containerStatus === 'ERROR' || containerStatus === 'EXPIRED') {
        const rawDetail = statusRes.data?.status ? ` (${String(statusRes.data.status)})` : '';
        const sanitizedDetail = redactText(rawDetail, secrets);
        const failMsg =
          containerStatus === 'EXPIRED'
            ? `Instagram media container (${creationId}) expired before publishing${sanitizedDetail}. Please try publishing again.`
            : `Instagram media container (${creationId}) failed processing with status ERROR${sanitizedDetail}.`;

        const errLog = logService.addLog({
          historyId,
          platform: 'instagram',
          mode: 'live',
          operation: 'Check Media Container Status',
          method: 'GET',
          endpoint: '/{creation_id}?fields=status_code',
          httpStatus: statusRes.status,
          outcome: 'error',
          message: failMsg,
        });

        const err = new AppError({
          statusCode: 502,
          code: containerStatus === 'EXPIRED' ? 'MEDIA_CONTAINER_EXPIRED' : 'MEDIA_CONTAINER_ERROR',
          message: failMsg,
          failedStage: 'check_container_status',
          logs: [log1, errLog],
        });
        err.creationId = creationId;
        throw err;
      }

      if (containerStatus !== 'IN_PROGRESS') {
        const unexpectedMsg = `Instagram media container (${creationId}) returned unexpected status "${redactText(
          containerStatus || 'UNKNOWN',
          secrets
        )}".`;
        const errLog = logService.addLog({
          historyId,
          platform: 'instagram',
          mode: 'live',
          operation: 'Check Media Container Status',
          method: 'GET',
          endpoint: '/{creation_id}?fields=status_code',
          httpStatus: statusRes.status,
          outcome: 'error',
          message: unexpectedMsg,
        });
        const err = new AppError({
          statusCode: 502,
          code: 'MEDIA_CONTAINER_ERROR',
          message: unexpectedMsg,
          failedStage: 'check_container_status',
          logs: [log1, errLog],
        });
        err.creationId = creationId;
        throw err;
      }

      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0 || attempts >= maxAttempts) {
        const timeoutMsg = `Instagram media container (${creationId}) remained IN_PROGRESS after ${timeoutMs}ms timeout (${attempts} poll attempt(s)).`;
        const timeoutLog = logService.addLog({
          historyId,
          platform: 'instagram',
          mode: 'live',
          operation: 'Check Media Container Status',
          method: 'GET',
          endpoint: '/{creation_id}?fields=status_code',
          httpStatus: 504,
          outcome: 'error',
          message: timeoutMsg,
        });
        const err = new AppError({
          statusCode: 504,
          code: 'MEDIA_CONTAINER_TIMEOUT',
          message: timeoutMsg,
          failedStage: 'check_container_status',
          logs: [log1, timeoutLog],
        });
        err.creationId = creationId;
        throw err;
      }

      await sleepFn(Math.min(intervalMs, remainingMs));
    }

    if (!statusLog) {
      const timeoutMsg = `Instagram media container (${creationId}) did not finish within ${timeoutMs}ms timeout.`;
      const timeoutLog = logService.addLog({
        historyId,
        platform: 'instagram',
        mode: 'live',
        operation: 'Check Media Container Status',
        method: 'GET',
        endpoint: '/{creation_id}?fields=status_code',
        httpStatus: 504,
        outcome: 'error',
        message: timeoutMsg,
      });
      const err = new AppError({
        statusCode: 504,
        code: 'MEDIA_CONTAINER_TIMEOUT',
        message: timeoutMsg,
        failedStage: 'check_container_status',
        logs: [log1, timeoutLog],
      });
      err.creationId = creationId;
      throw err;
    }

    // Stage 3: Publish media container only after FINISHED status
    const publishUrl = `${config.metaApiBaseUrl}/${encodedUserId}/media_publish`;
    const publishParams = new URLSearchParams({ creation_id: creationId });

    const step2 = await requestJson(publishUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: publishParams.toString(),
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets,
    });

    const publishedMediaId = step2.data?.id ? String(step2.data.id) : null;
    if (!step2.ok || !publishedMediaId) {
      const tokenInvalid = isMetaTokenAuthError(step2);
      const errMsg = tokenInvalid
        ? formatReconnectMessage(step2.errorMessage, 'Instagram access token is invalid or expired.')
        : `Media container (${creationId}) was created, but publishing failed: ${
            step2.errorMessage || 'Unknown upstream error'
          }`;

      const log2 = logService.addLog({
        historyId,
        platform: 'instagram',
        mode: 'live',
        operation: 'Publish Media Container',
        method: 'POST',
        endpoint: '/{ig_user_id}/media_publish',
        httpStatus: step2.status,
        outcome: 'error',
        message: errMsg,
      });

      const err = new AppError({
        statusCode: tokenInvalid ? 401 : step2.isTimeout ? 504 : 502,
        code: tokenInvalid ? 'TOKEN_EXPIRED' : 'MEDIA_PUBLISH_FAILED',
        message: errMsg,
        failedStage: 'publish_container',
        logs: [log1, statusLog, log2],
      });
      err.creationId = creationId;
      err.isTokenAuthError = tokenInvalid;
      throw err;
    }

    const log2 = logService.addLog({
      historyId,
      platform: 'instagram',
      mode: 'live',
      operation: 'Publish Media Container',
      method: 'POST',
      endpoint: '/{ig_user_id}/media_publish',
      httpStatus: step2.status,
      outcome: 'success',
      message: `Media published successfully (media_id: ${publishedMediaId})`,
    });

    return {
      result: {
        mode: 'live',
        isMock: false,
        published: true,
        creationId,
        publishedMediaId,
        failedStage: null,
      },
      logs: [log1, statusLog, log2],
    };
  }

  async function disconnect() {
    return { revoked: false, message: 'Stored Instagram credential removed.' };
  }

  return { metadata, validatePost, checkConnection, publishPost, disconnect };
}
