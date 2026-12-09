import { hasLiveCredentials } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { requestJson } from '../utils/httpClient.js';

/**
 * Creates the Instagram publishing service handling two-stage Graph API orchestration.
 */
export function createInstagramService({ config, logService, fetchImpl = fetch }) {
  const secrets = config.metaAccessToken ? [config.metaAccessToken] : [];

  function authHeaders(contentType) {
    return {
      Authorization: `Bearer ${config.metaAccessToken}`,
      ...(contentType ? { 'Content-Type': contentType } : {}),
    };
  }

  async function fetchAccountSummary() {
    if (config.publishMode === 'mock') {
      const log = logService.addLog({
        mode: 'mock',
        operation: 'Fetch Account Info (Mock)',
        method: 'GET',
        endpoint: '/{ig_user_id}',
        httpStatus: 200,
        outcome: 'success',
        message: 'Loaded simulated account @mock_demo_account',
      });

      return {
        accountSummary: {
          mode: 'mock',
          ready: true,
          account: {
            igUserId: 'mock_ig_user_17841400000000000',
            username: 'mock_demo_account',
          },
          warning: null,
        },
        logs: [log],
      };
    }

    if (!hasLiveCredentials(config)) {
      const warning = 'Live Instagram credentials are not configured on the server.';
      const log = logService.addLog({
        mode: 'live',
        operation: 'Fetch Account Info',
        method: 'GET',
        endpoint: '/{ig_user_id}',
        httpStatus: 500,
        outcome: 'error',
        message: warning,
      });

      return {
        accountSummary: {
          mode: 'live',
          ready: false,
          account: null,
          warning,
        },
        logs: [log],
      };
    }

    const encodedUserId = encodeURIComponent(config.igUserId);
    const url = `${config.metaApiBaseUrl}/${encodedUserId}?fields=id,username`;
    const res = await requestJson(url, {
      method: 'GET',
      headers: authHeaders(),
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets,
    });

    if (!res.ok || !res.data?.id) {
      const warning = res.errorMessage || 'Failed to retrieve Instagram account information.';
      const log = logService.addLog({
        mode: 'live',
        operation: 'Fetch Account Info',
        method: 'GET',
        endpoint: '/{ig_user_id}',
        httpStatus: res.status,
        outcome: 'error',
        message: warning,
      });

      return {
        accountSummary: {
          mode: 'live',
          ready: false,
          account: null,
          warning,
        },
        logs: [log],
      };
    }

    const igUserId = String(res.data.id);
    const username = res.data.username ? String(res.data.username) : igUserId;
    const log = logService.addLog({
      mode: 'live',
      operation: 'Fetch Account Info',
      method: 'GET',
      endpoint: '/{ig_user_id}',
      httpStatus: res.status,
      outcome: 'success',
      message: `Loaded live Instagram account @${username}`,
    });

    return {
      accountSummary: {
        mode: 'live',
        ready: true,
        account: { igUserId, username },
        warning: null,
      },
      logs: [log],
    };
  }

  async function publishImagePost({ imageUrl, caption }) {
    if (config.publishMode === 'live') {
      return publishLive({ imageUrl, caption });
    }
    return publishMock({ imageUrl, caption });
  }

  function publishMock({ imageUrl, caption }) {
    const stamp = Date.now();
    const creationId = `mock_creation_${stamp}`;
    const publishedMediaId = `mock_media_${stamp}`;

    const log1 = logService.addLog({
      mode: 'mock',
      operation: 'Create Media Container (Mock)',
      method: 'POST',
      endpoint: '/{ig_user_id}/media',
      httpStatus: 200,
      outcome: 'success',
      message: `Simulated container created for ${imageUrl} (creation_id: ${creationId})`,
    });

    const log2 = logService.addLog({
      mode: 'mock',
      operation: 'Publish Media Container (Mock)',
      method: 'POST',
      endpoint: '/{ig_user_id}/media_publish',
      httpStatus: 200,
      outcome: 'success',
      message: `Simulated media published${caption ? ' with caption' : ''} (media_id: ${publishedMediaId})`,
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

  async function publishLive({ imageUrl, caption }) {
    if (!hasLiveCredentials(config)) {
      throw new AppError({
        statusCode: 500,
        code: 'CONFIG_ERROR',
        message: 'Live Instagram credentials are not configured on the server.',
        failedStage: 'config',
      });
    }

    const encodedUserId = encodeURIComponent(config.igUserId);
    const createUrl = `${config.metaApiBaseUrl}/${encodedUserId}/media`;
    const createParams = new URLSearchParams({ image_url: imageUrl });
    if (caption) {
      createParams.set('caption', caption);
    }

    const step1 = await requestJson(createUrl, {
      method: 'POST',
      headers: authHeaders('application/x-www-form-urlencoded'),
      body: createParams.toString(),
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets,
    });

    const creationId = step1.data?.id ? String(step1.data.id) : null;
    if (!step1.ok || !creationId) {
      const log1 = logService.addLog({
        mode: 'live',
        operation: 'Create Media Container',
        method: 'POST',
        endpoint: '/{ig_user_id}/media',
        httpStatus: step1.status,
        outcome: 'error',
        message: step1.errorMessage || 'Failed to create Instagram media container.',
      });

      throw new AppError({
        statusCode: step1.isTimeout ? 504 : 502,
        code: 'MEDIA_CREATE_FAILED',
        message: step1.errorMessage || 'Failed to create Instagram media container.',
        failedStage: 'create_container',
        logs: [log1],
      });
    }

    const log1 = logService.addLog({
      mode: 'live',
      operation: 'Create Media Container',
      method: 'POST',
      endpoint: '/{ig_user_id}/media',
      httpStatus: step1.status,
      outcome: 'success',
      message: `Media container created (creation_id: ${creationId})`,
    });

    const publishUrl = `${config.metaApiBaseUrl}/${encodedUserId}/media_publish`;
    const publishParams = new URLSearchParams({ creation_id: creationId });

    const step2 = await requestJson(publishUrl, {
      method: 'POST',
      headers: authHeaders('application/x-www-form-urlencoded'),
      body: publishParams.toString(),
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets,
    });

    const publishedMediaId = step2.data?.id ? String(step2.data.id) : null;
    if (!step2.ok || !publishedMediaId) {
      const log2 = logService.addLog({
        mode: 'live',
        operation: 'Publish Media Container',
        method: 'POST',
        endpoint: '/{ig_user_id}/media_publish',
        httpStatus: step2.status,
        outcome: 'error',
        message: step2.errorMessage || 'Failed to publish Instagram media container.',
      });

      throw new AppError({
        statusCode: step2.isTimeout ? 504 : 502,
        code: 'MEDIA_PUBLISH_FAILED',
        message: `Media container (${creationId}) was created, but publishing failed: ${
          step2.errorMessage || 'Unknown upstream error'
        }`,
        failedStage: 'publish_container',
        logs: [log1, log2],
      });
    }

    const log2 = logService.addLog({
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
      logs: [log1, log2],
    };
  }

  return { publishImagePost, fetchAccountSummary };
}
