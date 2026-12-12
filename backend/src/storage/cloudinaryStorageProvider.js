import { createHash } from 'node:crypto';
import path from 'node:path';
import { AppError } from '../middleware/errorMiddleware.js';
import { isPublicHttpsOrigin } from '../config/env.js';

function signCloudinaryParams(params, apiSecret) {
  const serialized = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  return createHash('sha1').update(`${serialized}${apiSecret}`).digest('hex');
}

/**
 * Cloudinary signed HTTPS media storage provider using native fetch and node:crypto.
 */
export function createCloudinaryStorageProvider({ config, fetchImpl = fetch, secretRegistry } = {}) {
  secretRegistry?.register?.(config.cloudinaryApiKey);
  secretRegistry?.register?.(config.cloudinaryApiSecret);

  const isConfigured = Boolean(
    config.cloudinaryCloudName && config.cloudinaryApiKey && config.cloudinaryApiSecret
  );

  function assertConfigured() {
    if (!isConfigured) {
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_ERROR',
        message:
          'Cloudinary storage provider requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
        failedStage: 'storage',
      });
    }
  }

  async function save({ storedFilename, buffer, mimeType }) {
    assertConfigured();

    const baseName = path.parse(path.basename(storedFilename)).name;
    const timestamp = String(Math.floor(Date.now() / 1000));
    const folder = config.cloudinaryFolder || 'social-studio-media';
    const signature = signCloudinaryParams(
      {
        folder,
        public_id: baseName,
        timestamp,
      },
      config.cloudinaryApiSecret
    );

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), path.basename(storedFilename));
    form.append('api_key', config.cloudinaryApiKey);
    form.append('timestamp', timestamp);
    form.append('folder', folder);
    form.append('public_id', baseName);
    form.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudinaryCloudName)}/image/upload`;
    let res;
    try {
      res = await fetchImpl(endpoint, { method: 'POST', body: form });
    } catch {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: 'Failed to reach Cloudinary storage provider during upload.',
        failedStage: 'storage',
      });
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload?.secure_url || !isPublicHttpsOrigin(payload.secure_url)) {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: payload?.error?.message || `Cloudinary upload failed with HTTP ${res.status}.`,
        failedStage: 'storage',
      });
    }

    return {
      storageKey: payload.public_id || `${folder}/${baseName}`,
      publicUrl: payload.secure_url,
      isPublicHttps: true,
    };
  }

  async function readBuffer({ storageKey, publicUrl }) {
    assertConfigured();
    const deliveryUrl =
      publicUrl ||
      `https://res.cloudinary.com/${encodeURIComponent(config.cloudinaryCloudName)}/image/upload/${storageKey}`;

    let res;
    try {
      res = await fetchImpl(deliveryUrl, { method: 'GET' });
    } catch {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: 'Failed to read media file from Cloudinary storage.',
      });
    }

    if (res.status === 404) {
      throw new AppError({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media file was not found in Cloudinary storage.',
      });
    }

    if (!res.ok) {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: `Cloudinary download failed with HTTP ${res.status}.`,
      });
    }

    return Buffer.from(await res.arrayBuffer());
  }

  async function remove({ storageKey }) {
    assertConfigured();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = signCloudinaryParams(
      {
        public_id: storageKey,
        timestamp,
      },
      config.cloudinaryApiSecret
    );

    const form = new FormData();
    form.append('public_id', storageKey);
    form.append('api_key', config.cloudinaryApiKey);
    form.append('timestamp', timestamp);
    form.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudinaryCloudName)}/image/destroy`;
    let res;
    try {
      res = await fetchImpl(endpoint, { method: 'POST', body: form });
    } catch {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: 'Failed to reach Cloudinary storage provider during deletion.',
      });
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok && payload?.result !== 'not found') {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: payload?.error?.message || `Cloudinary deletion failed with HTTP ${res.status}.`,
      });
    }
  }

  return {
    metadata: {
      id: 'cloudinary',
      displayName: 'Cloudinary Storage',
      isPublicHttps: isConfigured,
      isConfigured,
    },
    save,
    readBuffer,
    delete: remove,
  };
}
