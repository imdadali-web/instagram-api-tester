import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, scryptSync } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '..', '..');

const PLACEHOLDER_VALUES = new Set([
  'your_ig_user_id_here',
  'your_backend_managed_access_token_here',
  'your_session_secret_here',
  'your_session_secret_hex_here',
  'your_scrypt_password_hash_here',
  'your_64_char_hex_encryption_key_here',
  'your_meta_app_id_here',
  'your_meta_app_secret_here',
  'your_redirect_uri_here',
  'your_meta_oauth_authorize_url_here',
  'your_meta_token_exchange_url_here',
  'your_approved_meta_oauth_scopes_here',
  'your_s3_bucket_name_here',
  'your_s3_access_key_id_here',
  'your_s3_secret_access_key_here',
  'https://cdn.example.com/media',
  'your_cloudinary_cloud_name_here',
  'your_cloudinary_api_key_here',
  'your_cloudinary_api_secret_here',
]);

export const REQUIRED_META_OAUTH_SCOPES = Object.freeze([
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
]);

export const OPTIONAL_META_OAUTH_SCOPES = Object.freeze(['business_management']);

export const DEFAULT_META_OAUTH_SCOPES = [
  ...REQUIRED_META_OAUTH_SCOPES,
  ...OPTIONAL_META_OAUTH_SCOPES,
].join(',');

const VALID_MEDIA_STORAGE_PROVIDERS = new Set(['local', 's3', 'cloudinary']);

/**
 * Checks whether a URL is a valid publicly routable HTTPS URL (rejecting localhost, loopback, .local, and private RFC-1918/link-local hosts).
 */
export function isPublicHttpsOrigin(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname === '::1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.local')
    ) {
      return false;
    }

    const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
    if (ipv4Match) {
      const octets = ipv4Match.slice(1).map(Number);
      if (octets.some((n) => n < 0 || n > 255)) {
        return false;
      }
      const [a, b] = octets;
      if (
        a === 127 ||
        a === 10 ||
        a === 0 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return false;
      }
    }

    if (hostname.includes(':')) {
      const lower = hostname.toLowerCase();
      if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:') || lower === '::') {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

function parseBooleanFlag(rawValue, defaultValue = false, varName = 'FLAG') {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return defaultValue;
  }
  const normalized = String(rawValue).trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(`Invalid ${varName} "${rawValue}". Expected "true" or "false".`);
}

function cleanValue(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return PLACEHOLDER_VALUES.has(trimmed) ? '' : trimmed;
}

function resolveBackendPath(rawPath, defaultRelativePath) {
  const cleaned = typeof rawPath === 'string' && rawPath.trim() ? rawPath.trim() : defaultRelativePath;
  if (cleaned === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(cleaned) ? cleaned : path.resolve(BACKEND_ROOT, cleaned);
}

function resolveDatabasePath(rawPath) {
  return resolveBackendPath(rawPath, './data/social_manager.db');
}

function hashDevPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Parses and validates backend configuration from environment variables.
 */
export function loadConfig(env = process.env) {
  const nodeEnv = (env.NODE_ENV || 'development').trim();
  const rawMode = (env.PUBLISH_MODE || 'mock').trim().toLowerCase();
  if (rawMode !== 'mock' && rawMode !== 'live') {
    throw new Error(`Invalid PUBLISH_MODE "${rawMode}". Expected "mock" or "live".`);
  }

  const metaOauthEnabled = parseBooleanFlag(env.META_OAUTH_ENABLED, false, 'META_OAUTH_ENABLED');

  const rawTimeout = env.REQUEST_TIMEOUT_MS !== undefined ? Number(env.REQUEST_TIMEOUT_MS) : 20000;
  if (!Number.isFinite(rawTimeout) || rawTimeout <= 0) {
    throw new Error(`Invalid REQUEST_TIMEOUT_MS "${env.REQUEST_TIMEOUT_MS}". Expected positive number.`);
  }

  const rawPort = env.PORT !== undefined ? Number(env.PORT) : 5000;
  const port = Number.isFinite(rawPort) && rawPort > 0 ? rawPort : 5000;

  const mediaStorageProvider = (env.MEDIA_STORAGE_PROVIDER || 'local').trim().toLowerCase();
  if (!VALID_MEDIA_STORAGE_PROVIDERS.has(mediaStorageProvider)) {
    throw new Error(
      `Invalid MEDIA_STORAGE_PROVIDER "${mediaStorageProvider}". Expected "local", "s3", or "cloudinary".`
    );
  }

  const rawMaxSizeMb =
    env.MEDIA_MAX_SIZE_MB !== undefined && String(env.MEDIA_MAX_SIZE_MB).trim() !== ''
      ? Number(env.MEDIA_MAX_SIZE_MB)
      : 8;
  if (!Number.isFinite(rawMaxSizeMb) || rawMaxSizeMb <= 0 || rawMaxSizeMb > 50) {
    throw new Error(`Invalid MEDIA_MAX_SIZE_MB "${env.MEDIA_MAX_SIZE_MB}". Expected number between 1 and 50.`);
  }

  const rawTempTtlHours =
    env.MEDIA_TEMP_TTL_HOURS !== undefined && String(env.MEDIA_TEMP_TTL_HOURS).trim() !== ''
      ? Number(env.MEDIA_TEMP_TTL_HOURS)
      : 24;
  if (!Number.isFinite(rawTempTtlHours) || rawTempTtlHours <= 0) {
    throw new Error(`Invalid MEDIA_TEMP_TTL_HOURS "${env.MEDIA_TEMP_TTL_HOURS}". Expected positive number.`);
  }

  const mediaLocalDir = resolveBackendPath(env.MEDIA_LOCAL_DIR, './uploads/media');
  const mediaPublicBaseUrl = cleanValue(env.MEDIA_PUBLIC_BASE_URL).replace(/\/+$/, '');
  if (mediaPublicBaseUrl) {
    try {
      new URL(mediaPublicBaseUrl);
    } catch {
      throw new Error(`Invalid MEDIA_PUBLIC_BASE_URL "${mediaPublicBaseUrl}". Expected a valid URL.`);
    }
  }

  const s3PublicBaseUrl = cleanValue(env.S3_PUBLIC_BASE_URL).replace(/\/+$/, '');
  const s3Endpoint = cleanValue(env.S3_ENDPOINT).replace(/\/+$/, '');

  const rawIgPollInterval =
    env.IG_CONTAINER_POLL_INTERVAL_MS !== undefined && String(env.IG_CONTAINER_POLL_INTERVAL_MS).trim() !== ''
      ? Number(env.IG_CONTAINER_POLL_INTERVAL_MS)
      : 2000;
  if (!Number.isFinite(rawIgPollInterval) || rawIgPollInterval <= 0 || rawIgPollInterval > 60000) {
    throw new Error(
      `Invalid IG_CONTAINER_POLL_INTERVAL_MS "${env.IG_CONTAINER_POLL_INTERVAL_MS}". Expected number between 1 and 60000 ms.`
    );
  }

  const rawIgPollTimeout =
    env.IG_CONTAINER_POLL_TIMEOUT_MS !== undefined && String(env.IG_CONTAINER_POLL_TIMEOUT_MS).trim() !== ''
      ? Number(env.IG_CONTAINER_POLL_TIMEOUT_MS)
      : 60000;
  if (
    !Number.isFinite(rawIgPollTimeout) ||
    rawIgPollTimeout < rawIgPollInterval ||
    rawIgPollTimeout > 300000
  ) {
    throw new Error(
      `Invalid IG_CONTAINER_POLL_TIMEOUT_MS "${env.IG_CONTAINER_POLL_TIMEOUT_MS}". Expected between IG_CONTAINER_POLL_INTERVAL_MS and 300000 ms.`
    );
  }

  const rawDedupeWindowMs =
    env.PUBLISH_DEDUPE_WINDOW_MS !== undefined && String(env.PUBLISH_DEDUPE_WINDOW_MS).trim() !== ''
      ? Number(env.PUBLISH_DEDUPE_WINDOW_MS)
      : 5000;
  if (!Number.isFinite(rawDedupeWindowMs) || rawDedupeWindowMs < 0 || rawDedupeWindowMs > 3600000) {
    throw new Error(
      `Invalid PUBLISH_DEDUPE_WINDOW_MS "${env.PUBLISH_DEDUPE_WINDOW_MS}". Expected number between 0 and 3600000 ms.`
    );
  }

  const rawSchedulerPollIntervalMs =
    env.SCHEDULER_POLL_INTERVAL_MS !== undefined && String(env.SCHEDULER_POLL_INTERVAL_MS).trim() !== ''
      ? Number(env.SCHEDULER_POLL_INTERVAL_MS)
      : 15000;
  if (
    !Number.isFinite(rawSchedulerPollIntervalMs) ||
    rawSchedulerPollIntervalMs < 0 ||
    rawSchedulerPollIntervalMs > 300000
  ) {
    throw new Error(
      `Invalid SCHEDULER_POLL_INTERVAL_MS "${env.SCHEDULER_POLL_INTERVAL_MS}". Expected number between 0 and 300000 ms.`
    );
  }

  const rawSchedulerLockTimeoutMs =
    env.SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS !== undefined &&
    String(env.SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS).trim() !== ''
      ? Number(env.SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS)
      : 300000;
  if (
    !Number.isFinite(rawSchedulerLockTimeoutMs) ||
    rawSchedulerLockTimeoutMs < 1000 ||
    rawSchedulerLockTimeoutMs > 3600000
  ) {
    throw new Error(
      `Invalid SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS "${env.SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS}". Expected number between 1000 and 3600000 ms.`
    );
  }

  let adminPasswordHash = cleanValue(env.ADMIN_PASSWORD_HASH);
  const rawAdminPassword = cleanValue(env.ADMIN_PASSWORD);
  if (!adminPasswordHash && rawAdminPassword && nodeEnv !== 'production') {
    adminPasswordHash = hashDevPassword(rawAdminPassword);
  }

  const sessionSecret =
    cleanValue(env.SESSION_SECRET) ||
    (nodeEnv === 'production' ? '' : randomBytes(32).toString('hex'));

  const metaApiBaseUrl = (env.META_API_BASE_URL || 'https://graph.facebook.com/v27.0')
    .trim()
    .replace(/\/+$/, '');
  const versionMatch = /\/(v\d+\.\d+)$/i.exec(metaApiBaseUrl);
  const graphVersion = versionMatch ? versionMatch[1] : 'v27.0';

  const metaOauthAuthorizeUrl =
    cleanValue(env.META_OAUTH_AUTHORIZE_URL) || `https://www.facebook.com/${graphVersion}/dialog/oauth`;
  const metaTokenExchangeUrl =
    cleanValue(env.META_TOKEN_EXCHANGE_URL) || `${metaApiBaseUrl}/oauth/access_token`;
  const metaOauthScopes = cleanValue(env.META_OAUTH_SCOPES) || DEFAULT_META_OAUTH_SCOPES;

  return Object.freeze({
    port,
    nodeEnv,
    frontendOrigin: (env.FRONTEND_ORIGIN || 'http://localhost:5173').trim(),
    publishMode: rawMode,
    metaOauthEnabled,
    databasePath: resolveDatabasePath(env.DATABASE_PATH),
    adminUsername: (env.ADMIN_USERNAME || 'admin').trim(),
    adminPasswordHash,
    sessionSecret,
    tokenEncryptionKey: cleanValue(env.TOKEN_ENCRYPTION_KEY),
    metaApiBaseUrl,
    metaAppId: cleanValue(env.META_APP_ID),
    metaAppSecret: cleanValue(env.META_APP_SECRET),
    metaRedirectUri: cleanValue(env.META_REDIRECT_URI),
    metaOauthAuthorizeUrl,
    metaTokenExchangeUrl,
    metaOauthScopes,
    igUserId: cleanValue(env.IG_USER_ID),
    metaAccessToken: cleanValue(env.META_ACCESS_TOKEN),
    requestTimeoutMs: Math.floor(rawTimeout),
    igContainerPollIntervalMs: Math.floor(rawIgPollInterval),
    igContainerPollTimeoutMs: Math.floor(rawIgPollTimeout),
    publishDedupeWindowMs: Math.floor(rawDedupeWindowMs),
    schedulerPollIntervalMs: Math.floor(rawSchedulerPollIntervalMs),
    schedulerProcessingLockTimeoutMs: Math.floor(rawSchedulerLockTimeoutMs),
    mediaStorageProvider,
    mediaMaxSizeMb: rawMaxSizeMb,
    mediaMaxSizeBytes: Math.floor(rawMaxSizeMb * 1024 * 1024),
    mediaLocalDir,
    mediaPublicBaseUrl,
    mediaTempTtlHours: rawTempTtlHours,
    s3Bucket: cleanValue(env.S3_BUCKET),
    s3Region: (cleanValue(env.S3_REGION) || 'us-east-1').trim(),
    s3AccessKeyId: cleanValue(env.S3_ACCESS_KEY_ID),
    s3SecretAccessKey: cleanValue(env.S3_SECRET_ACCESS_KEY),
    s3PublicBaseUrl,
    s3Endpoint,
    cloudinaryCloudName: cleanValue(env.CLOUDINARY_CLOUD_NAME),
    cloudinaryApiKey: cleanValue(env.CLOUDINARY_API_KEY),
    cloudinaryApiSecret: cleanValue(env.CLOUDINARY_API_SECRET),
    cloudinaryFolder: cleanValue(env.CLOUDINARY_FOLDER) || 'social-studio-media',
  });
}

/**
 * Returns true when legacy single-account live Meta settings are present.
 */
export function hasLiveCredentials(config) {
  return Boolean(config?.metaApiBaseUrl && config?.igUserId && config?.metaAccessToken);
}

/**
 * Returns true when Meta OAuth app credentials and endpoints are configured.
 */
export function hasMetaOAuthConfig(config) {
  return Boolean(
    config?.metaAppId &&
      config?.metaAppSecret &&
      config?.metaRedirectUri &&
      config?.metaOauthAuthorizeUrl &&
      config?.metaTokenExchangeUrl
  );
}

/**
 * Validates whether a granted or requested scope list includes all 6 required Meta permissions.
 */
export function validateRequiredMetaScopes(scopes = []) {
  const scopeSet = new Set(
    (Array.isArray(scopes) ? scopes : String(scopes || '').split(','))
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const missing = REQUIRED_META_OAUTH_SCOPES.filter((reqScope) => !scopeSet.has(reqScope));
  return {
    valid: missing.length === 0,
    missing,
    granted: [...scopeSet],
  };
}
