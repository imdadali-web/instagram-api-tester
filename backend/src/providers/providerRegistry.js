import { AppError } from '../middleware/errorMiddleware.js';

/**
 * Registry mapping platform identifiers (e.g. "instagram", "facebook_page")
 * to isolated provider implementations.
 */
export function createProviderRegistry(initialProviders = []) {
  const providers = new Map();

  function register(provider) {
    if (!provider?.metadata?.id) {
      throw new Error('Provider must define metadata.id');
    }
    providers.set(provider.metadata.id, provider);
  }

  for (const provider of initialProviders) {
    register(provider);
  }

  function get(platform) {
    const provider = providers.get(platform);
    if (!provider) {
      throw new AppError({
        statusCode: 400,
        code: 'UNSUPPORTED_PLATFORM',
        message: `Platform "${platform}" is not supported.`,
      });
    }
    return provider;
  }

  function has(platform) {
    return providers.has(platform);
  }

  function listMetadata() {
    return Array.from(providers.values()).map((p) => p.metadata);
  }

  return { register, get, has, listMetadata };
}
