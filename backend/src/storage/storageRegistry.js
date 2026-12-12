import { createLocalStorageProvider } from './localStorageProvider.js';
import { createS3StorageProvider } from './s3StorageProvider.js';
import { createCloudinaryStorageProvider } from './cloudinaryStorageProvider.js';
import { AppError } from '../middleware/errorMiddleware.js';

/**
 * Registry mapping MEDIA_STORAGE_PROVIDER ids to concrete storage provider instances.
 */
export function createStorageRegistry({ config, fetchImpl = fetch, secretRegistry, customProviders = {} } = {}) {
  const providers = new Map([
    ['local', customProviders.local || createLocalStorageProvider({ config, secretRegistry })],
    ['s3', customProviders.s3 || createS3StorageProvider({ config, fetchImpl, secretRegistry })],
    [
      'cloudinary',
      customProviders.cloudinary || createCloudinaryStorageProvider({ config, fetchImpl, secretRegistry }),
    ],
  ]);

  function getProvider(providerId) {
    const provider = providers.get(providerId);
    if (!provider) {
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_ERROR',
        message: `Unsupported media storage provider "${providerId}".`,
      });
    }
    return provider;
  }

  function getActiveProvider() {
    return getProvider(config.mediaStorageProvider || 'local');
  }

  return {
    getProvider,
    getActiveProvider,
  };
}
