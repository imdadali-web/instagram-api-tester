export class ApiClientError extends Error {
  constructor({ code = 'REQUEST_FAILED', message, httpStatus = 500, failedStage = null, logs = [] }) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.failedStage = failedStage;
    this.logs = logs;
  }
}

async function request(path, options = {}) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers || {}),
  };

  const response = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.success) {
    throw new ApiClientError({
      code: payload?.error?.code || 'REQUEST_FAILED',
      message: payload?.error?.message || `Request failed with HTTP ${response.status}`,
      httpStatus: payload?.error?.httpStatus || response.status,
      failedStage: payload?.error?.failedStage || null,
      logs: Array.isArray(payload?.logs) ? payload.logs : [],
    });
  }

  return payload;
}

export function getHealth() {
  return request('/api/health', { method: 'GET' });
}

export function getSession() {
  return request('/api/auth/session', { method: 'GET' });
}

export function login({ username, password }) {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function logout() {
  return request('/api/auth/logout', { method: 'POST' });
}

export function getOverview() {
  return request('/api/overview', { method: 'GET' });
}

export function getProviders() {
  return request('/api/providers', { method: 'GET' });
}

export function getAccounts({ platform, status } = {}) {
  const params = new URLSearchParams();
  if (platform) params.set('platform', platform);
  if (status) params.set('status', status);
  const qs = params.toString();
  return request(`/api/accounts${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export function verifyAccount(accountId) {
  return request(`/api/accounts/${encodeURIComponent(accountId)}/verify`, { method: 'GET' });
}

export function disconnectAccount(accountId) {
  return request(`/api/accounts/${encodeURIComponent(accountId)}/disconnect`, { method: 'POST' });
}

export function mockConnectAccount({ platform, displayName, username }) {
  return request('/api/oauth/mock/connect', {
    method: 'POST',
    body: JSON.stringify({ platform, displayName, username }),
  });
}

export function getMediaConfig() {
  return request('/api/media/config', { method: 'GET' });
}

export function uploadMedia({ file, onProgress, xhrFactory = () => new XMLHttpRequest() } = {}) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);

    const xhr = xhrFactory();
    xhr.open('POST', '/api/media/upload');
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

    if (xhr.upload && typeof onProgress === 'function') {
      xhr.upload.onprogress = (event) => {
        if (event?.lengthComputable && event.total > 0) {
          onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
        }
      };
    }

    xhr.onload = () => {
      let payload = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && payload?.success) {
        resolve(payload);
        return;
      }

      reject(
        new ApiClientError({
          code: payload?.error?.code || 'UPLOAD_FAILED',
          message: payload?.error?.message || `Upload failed with HTTP ${xhr.status || 500}`,
          httpStatus: payload?.error?.httpStatus || xhr.status || 500,
          failedStage: payload?.error?.failedStage || 'validation',
          logs: Array.isArray(payload?.logs) ? payload.logs : [],
        })
      );
    };

    xhr.onerror = () => {
      reject(
        new ApiClientError({
          code: 'NETWORK_ERROR',
          message: 'Network error while uploading image file.',
          httpStatus: 0,
          failedStage: 'upload',
        })
      );
    };

    xhr.onabort = () => {
      reject(
        new ApiClientError({
          code: 'UPLOAD_ABORTED',
          message: 'Image upload was cancelled.',
          httpStatus: 0,
          failedStage: 'upload',
        })
      );
    };

    xhr.send(formData);
  });
}

export function deleteMedia(mediaId) {
  return request(`/api/media/${encodeURIComponent(mediaId)}`, { method: 'DELETE' });
}

export function publishPost({ accountId, mediaId, imageUrl, caption, imageFile, idempotencyKey }) {
  const extraHeaders = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};

  if (imageFile) {
    const formData = new FormData();
    formData.append('accountId', accountId);
    if (caption) formData.append('caption', caption);
    formData.append('imageFile', imageFile);
    return request('/api/posts/publish', {
      method: 'POST',
      headers: extraHeaders,
      body: formData,
    });
  }

  return request('/api/posts/publish', {
    method: 'POST',
    headers: extraHeaders,
    body: JSON.stringify({
      accountId,
      ...(mediaId ? { mediaId } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      caption,
    }),
  });
}

export function getHistory({ platform, accountId, status, limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (platform) params.set('platform', platform);
  if (accountId) params.set('accountId', accountId);
  if (status) params.set('status', status);
  return request(`/api/history?${params.toString()}`, { method: 'GET' });
}

export function getHistoryDetail(historyId) {
  return request(`/api/history/${encodeURIComponent(historyId)}`, { method: 'GET' });
}

export function getLogs() {
  return request('/api/logs', { method: 'GET' });
}

export function clearLogs() {
  return request('/api/logs', { method: 'DELETE' });
}

export function createScheduledPost({ accountId, mediaId, imageUrl, caption, scheduledAt }) {
  return request('/api/scheduled-posts', {
    method: 'POST',
    body: JSON.stringify({
      accountId,
      ...(mediaId ? { mediaId } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      caption,
      scheduledAt,
    }),
  });
}

export function getScheduledPosts({ start, end, accountId, platform, status } = {}) {
  const params = new URLSearchParams();
  if (start) params.set('start', start);
  if (end) params.set('end', end);
  if (accountId) params.set('accountId', accountId);
  if (platform) params.set('platform', platform);
  if (status) params.set('status', status);
  const qs = params.toString();
  return request(`/api/scheduled-posts${qs ? `?${qs}` : ''}`, { method: 'GET' });
}

export function getScheduledPostDetail(id) {
  return request(`/api/scheduled-posts/${encodeURIComponent(id)}`, { method: 'GET' });
}

export function updateScheduledPost(id, patch) {
  return request(`/api/scheduled-posts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function cancelScheduledPost(id) {
  return request(`/api/scheduled-posts/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
  });
}

export function retryScheduledPost(id, { scheduledAt } = {}) {
  return request(`/api/scheduled-posts/${encodeURIComponent(id)}/retry`, {
    method: 'POST',
    body: JSON.stringify(scheduledAt ? { scheduledAt } : {}),
  });
}
