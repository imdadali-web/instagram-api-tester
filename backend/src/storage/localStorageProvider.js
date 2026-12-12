import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../middleware/errorMiddleware.js';
import { isPublicHttpsOrigin } from '../config/env.js';

const SAFE_STORAGE_KEY_PATTERN = /^[0-9a-f-]+\.(?:jpg|png)$/i;

/**
 * Private local filesystem media storage provider for development and Mock Mode.
 */
export function createLocalStorageProvider({ config, secretRegistry } = {}) {
  const baseDir = path.resolve(config.mediaLocalDir);
  secretRegistry?.register?.(baseDir);

  const publicBaseUrl = config.mediaPublicBaseUrl || '';
  const hasPublicHttpsBase = isPublicHttpsOrigin(publicBaseUrl);

  function resolveSafeTargetPath(storageKey) {
    if (typeof storageKey !== 'string' || !SAFE_STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid media storage key.',
        failedStage: 'validation',
      });
    }
    const targetPath = path.resolve(baseDir, storageKey);
    const normalizedPrefix = baseDir.endsWith(path.sep) ? baseDir : `${baseDir}${path.sep}`;
    if (!targetPath.startsWith(normalizedPrefix)) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Invalid media storage path.',
        failedStage: 'validation',
      });
    }
    return targetPath;
  }

  async function save({ storedFilename, buffer }) {
    const storageKey = path.basename(storedFilename);
    const targetPath = resolveSafeTargetPath(storageKey);

    try {
      await fs.mkdir(baseDir, { recursive: true });
      await fs.writeFile(targetPath, buffer);
    } catch {
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_ERROR',
        message: 'Failed to store uploaded media in local storage.',
        failedStage: 'storage',
      });
    }

    const publicUrl = hasPublicHttpsBase ? `${publicBaseUrl}/${encodeURIComponent(storageKey)}` : null;

    return {
      storageKey,
      publicUrl,
      isPublicHttps: Boolean(hasPublicHttpsBase && publicUrl),
    };
  }

  async function readBuffer({ storageKey }) {
    const targetPath = resolveSafeTargetPath(storageKey);
    try {
      return await fs.readFile(targetPath);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        throw new AppError({
          statusCode: 404,
          code: 'MEDIA_NOT_FOUND',
          message: 'Media file was not found in storage.',
        });
      }
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_ERROR',
        message: 'Failed to read media file from local storage.',
      });
    }
  }

  async function remove({ storageKey }) {
    const targetPath = resolveSafeTargetPath(storageKey);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        return;
      }
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_ERROR',
        message: 'Failed to delete media file from local storage.',
      });
    }
  }

  return {
    metadata: {
      id: 'local',
      displayName: 'Local Filesystem Storage',
      isPublicHttps: hasPublicHttpsBase,
      isConfigured: true,
    },
    save,
    readBuffer,
    delete: remove,
  };
}
