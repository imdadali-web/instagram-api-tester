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
  const response = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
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

export function getAccount() {
  return request('/api/account', { method: 'GET' });
}

export function publishPost({ imageUrl, caption }) {
  return request('/api/posts/publish', {
    method: 'POST',
    body: JSON.stringify({ imageUrl, caption }),
  });
}

export function getLogs() {
  return request('/api/logs', { method: 'GET' });
}

export function clearLogs() {
  return request('/api/logs', { method: 'DELETE' });
}
