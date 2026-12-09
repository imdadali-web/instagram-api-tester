const PLACEHOLDER_VALUES = new Set([
  'your_ig_user_id_here',
  'your_backend_managed_access_token_here',
  'your_session_secret_here',
  'your_meta_app_id_here',
  'your_meta_app_secret_here',
  'your_redirect_uri_here',
]);

function cleanValue(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return PLACEHOLDER_VALUES.has(trimmed) ? '' : trimmed;
}

/**
 * Parses and validates backend PublishingConfiguration from environment variables.
 * Throws immediately when PUBLISH_MODE or REQUEST_TIMEOUT_MS is invalid.
 */
export function loadConfig(env = process.env) {
  const rawMode = (env.PUBLISH_MODE || 'mock').trim().toLowerCase();
  if (rawMode !== 'mock' && rawMode !== 'live') {
    throw new Error(`Invalid PUBLISH_MODE "${rawMode}". Expected "mock" or "live".`);
  }

  const rawTimeout = env.REQUEST_TIMEOUT_MS !== undefined ? Number(env.REQUEST_TIMEOUT_MS) : 20000;
  if (!Number.isFinite(rawTimeout) || rawTimeout <= 0) {
    throw new Error(`Invalid REQUEST_TIMEOUT_MS "${env.REQUEST_TIMEOUT_MS}". Expected positive number.`);
  }

  const rawPort = env.PORT !== undefined ? Number(env.PORT) : 5000;
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 5000;

  return Object.freeze({
    port,
    nodeEnv: (env.NODE_ENV || 'development').trim(),
    frontendOrigin: (env.FRONTEND_ORIGIN || 'http://localhost:5173').trim(),
    publishMode: rawMode,
    metaApiBaseUrl: (env.META_API_BASE_URL || 'https://graph.facebook.com/v27.0')
      .trim()
      .replace(/\/+$/, ''),
    igUserId: cleanValue(env.IG_USER_ID),
    metaAccessToken: cleanValue(env.META_ACCESS_TOKEN),
    requestTimeoutMs: Math.floor(rawTimeout),
  });
}

/**
 * Returns true when all required live-mode Meta settings are present.
 */
export function hasLiveCredentials(config) {
  return Boolean(config?.metaApiBaseUrl && config?.igUserId && config?.metaAccessToken);
}
