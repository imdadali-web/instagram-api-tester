import { AppError } from '../middleware/errorMiddleware.js';
import { requestJson } from '../utils/httpClient.js';
import { formatReconnectMessage, isMetaTokenAuthError } from '../utils/metaAuthErrors.js';
import { validateFacebookPagePayload } from '../utils/validators.js';

/**
 * Facebook Page publishing provider supporting text-only, image URL, and multipart uploads.
 */
export function createFacebookPageProvider({ config, fetchImpl = fetch, secretRegistry }) {
  const metadata = Object.freeze({
    id: 'facebook_page',
    displayName: 'Facebook Page',
    capabilities: Object.freeze({
      supportsTextOnly: true,
      supportsImageUrl: true,
      supportsImageUpload: true,
      supportsEdit: false,
      supportsDelete: false,
      maxCaptionLength: 63206,
    }),
  });

  function validatePost(payload) {
    return validateFacebookPagePayload(payload);
  }

  async function checkConnection({ account, accessToken }) {
    if (account.isMock || config.publishMode === 'mock') {
      return {
        valid: true,
        status: 'active',
        displayName: account.displayName,
        username: account.username,
        httpStatus: 200,
        message: 'Mock Facebook Page account is active.',
      };
    }

    secretRegistry?.register(accessToken);
    const encodedId = encodeURIComponent(account.externalAccountId);
    const url = `${config.metaApiBaseUrl}/${encodedId}?fields=id,name`;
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
          ? formatReconnectMessage(res.errorMessage, 'Facebook Page access token is invalid or expired.')
          : res.errorMessage || 'Failed to verify Facebook Page connection.',
      };
    }

    return {
      valid: true,
      status: 'active',
      displayName: res.data.name || account.displayName,
      username: account.username,
      httpStatus: res.status,
      message: `Verified Facebook Page "${res.data.name || res.data.id}"`,
    };
  }

  async function publishPost({ account, accessToken, payload, mode, logService, historyId, mediaContext = null }) {
    const uploadedMedia = mediaContext?.media || null;
    const postType = uploadedMedia || payload.imageFile
      ? 'image_upload'
      : payload.imageUrl
      ? 'image_url'
      : 'text';
    const endpointPattern = postType === 'text' ? '/{page_id}/feed' : '/{page_id}/photos';

    if (mode === 'mock' || account.isMock) {
      const publishedMediaId = `mock_fb_post_${Date.now()}`;
      const log = logService.addLog({
        historyId,
        platform: 'facebook_page',
        mode: 'mock',
        operation: `Publish Facebook Page (${postType}) (Mock)`,
        method: 'POST',
        endpoint: endpointPattern,
        httpStatus: 200,
        outcome: 'success',
        message: `Simulated Facebook Page post created (post_id: ${publishedMediaId})`,
      });

      return {
        result: {
          mode: 'mock',
          isMock: true,
          published: true,
          creationId: null,
          publishedMediaId,
          failedStage: null,
        },
        logs: [log],
      };
    }

    secretRegistry?.register(accessToken);
    const secrets = secretRegistry?.getSecrets() || [accessToken];
    const encodedPageId = encodeURIComponent(account.externalAccountId);

    let url;
    let body;
    const headers = { Authorization: `Bearer ${accessToken}` };

    if (postType === 'text') {
      url = `${config.metaApiBaseUrl}/${encodedPageId}/feed`;
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams({ message: payload.caption }).toString();
    } else if (postType === 'image_url') {
      url = `${config.metaApiBaseUrl}/${encodedPageId}/photos`;
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      const params = new URLSearchParams({ url: payload.imageUrl });
      if (payload.caption) {
        params.set('caption', payload.caption);
      }
      body = params.toString();
    } else if (uploadedMedia) {
      url = `${config.metaApiBaseUrl}/${encodedPageId}/photos`;
      if (uploadedMedia.isPublicHttps && uploadedMedia.publicUrl) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        const params = new URLSearchParams({ url: uploadedMedia.publicUrl });
        if (payload.caption) {
          params.set('caption', payload.caption);
        }
        body = params.toString();
      } else {
        const buffer = await mediaContext.storageProvider.readBuffer({
          storageKey: uploadedMedia.storageKey,
          publicUrl: uploadedMedia.publicUrl,
        });
        const formData = new FormData();
        const blob = new Blob([buffer], { type: uploadedMedia.mimeType });
        formData.append('source', blob, uploadedMedia.originalFilename || 'upload.jpg');
        if (payload.caption) {
          formData.append('caption', payload.caption);
        }
        body = formData;
      }
    } else {
      url = `${config.metaApiBaseUrl}/${encodedPageId}/photos`;
      const formData = new FormData();
      const blob = new Blob([payload.imageFile.buffer], { type: payload.imageFile.mimetype });
      formData.append('source', blob, payload.imageFile.originalname || 'upload.jpg');
      if (payload.caption) {
        formData.append('caption', payload.caption);
      }
      body = formData;
    }

    const res = await requestJson(url, {
      method: 'POST',
      headers,
      body,
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets,
    });

    const publishedMediaId = res.data?.post_id || res.data?.id ? String(res.data.post_id || res.data.id) : null;
    if (!res.ok || !publishedMediaId) {
      const tokenInvalid = isMetaTokenAuthError(res);
      const errMsg = tokenInvalid
        ? formatReconnectMessage(res.errorMessage, 'Facebook Page access token is invalid or expired.')
        : res.errorMessage || 'Failed to publish post to Facebook Page.';

      const log = logService.addLog({
        historyId,
        platform: 'facebook_page',
        mode: 'live',
        operation: `Publish Facebook Page (${postType})`,
        method: 'POST',
        endpoint: endpointPattern,
        httpStatus: res.status,
        outcome: 'error',
        message: errMsg,
      });

      const err = new AppError({
        statusCode: tokenInvalid ? 401 : res.isTimeout ? 504 : 502,
        code: tokenInvalid ? 'TOKEN_EXPIRED' : 'PROVIDER_PUBLISH_FAILED',
        message: errMsg,
        failedStage: 'provider_publish',
        logs: [log],
      });
      err.isTokenAuthError = tokenInvalid;
      throw err;
    }

    const log = logService.addLog({
      historyId,
      platform: 'facebook_page',
      mode: 'live',
      operation: `Publish Facebook Page (${postType})`,
      method: 'POST',
      endpoint: endpointPattern,
      httpStatus: res.status,
      outcome: 'success',
      message: `Facebook Page post published successfully (post_id: ${publishedMediaId})`,
    });

    return {
      result: {
        mode: 'live',
        isMock: false,
        published: true,
        creationId: null,
        publishedMediaId,
        failedStage: null,
      },
      logs: [log],
    };
  }

  async function disconnect() {
    return { revoked: false, message: 'Stored Facebook Page credential removed.' };
  }

  return { metadata, validatePost, checkConnection, publishPost, disconnect };
}
