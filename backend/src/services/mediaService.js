import { randomUUID } from 'node:crypto';
import { AppError } from '../middleware/errorMiddleware.js';
import { ALLOWED_MEDIA_MIME_TYPES, validateUploadedImage } from '../utils/mediaValidation.js';

/**
 * Strips private internal fields (storageKey, local filesystem paths, workspaceId) from media responses.
 */
export function toSafeMediaDto(media) {
  if (!media) {
    return null;
  }
  return {
    id: media.id,
    storageProvider: media.storageProvider,
    originalFilename: media.originalFilename,
    mimeType: media.mimeType,
    byteSize: media.byteSize,
    previewUrl: media.previewUrl,
    publicUrl: media.publicUrl,
    isPublicHttps: Boolean(media.isPublicHttps),
    status: media.status,
    createdAt: media.createdAt,
  };
}

/**
 * Orchestrates validated multipart uploads, preview reads, publish retention, and temporary cleanup.
 */
export function createMediaService({ config, mediaRepo, storageRegistry, logService } = {}) {
  function getClientConfig() {
    const activeProvider = storageRegistry.getActiveProvider();
    return {
      maxSizeMb: config.mediaMaxSizeMb,
      maxSizeBytes: config.mediaMaxSizeBytes,
      allowedFormats: [...ALLOWED_MEDIA_MIME_TYPES],
      storageProvider: activeProvider.metadata.id,
      isPublicHttpsConfigured: Boolean(activeProvider.metadata.isPublicHttps),
    };
  }

  async function uploadImage({ file, workspaceId = 'default' }) {
    const validated = validateUploadedImage({
      file,
      maxSizeBytes: config.mediaMaxSizeBytes,
      maxSizeMb: config.mediaMaxSizeMb,
    });

    const mediaId = randomUUID();
    const storedFilename = `${mediaId}.${validated.extension}`;
    const activeProvider = storageRegistry.getActiveProvider();
    const previewUrl = `/api/media/${mediaId}/content`;

    let saved;
    try {
      saved = await activeProvider.save({
        mediaId,
        storedFilename,
        buffer: file.buffer,
        mimeType: validated.mimeType,
      });
    } catch (err) {
      logService?.record?.({
        platform: 'system',
        mode: config.publishMode,
        operation: 'MEDIA_UPLOAD',
        method: 'POST',
        endpoint: '/api/media/upload',
        httpStatus: err?.statusCode || 500,
        outcome: 'error',
        message: err?.message || 'Storage provider failed during media upload.',
      });
      throw err;
    }

    try {
      const record = mediaRepo.createMediaRecord({
        id: mediaId,
        workspaceId,
        storageProvider: activeProvider.metadata.id,
        storageKey: saved.storageKey,
        storedFilename,
        originalFilename: validated.originalFilename,
        mimeType: validated.mimeType,
        byteSize: validated.byteSize,
        previewUrl,
        publicUrl: saved.publicUrl || null,
        isPublicHttps: Boolean(saved.isPublicHttps),
        status: 'temporary',
      });

      logService?.record?.({
        platform: 'system',
        mode: config.publishMode,
        operation: 'MEDIA_UPLOAD',
        method: 'POST',
        endpoint: '/api/media/upload',
        httpStatus: 201,
        outcome: 'success',
        message: `Uploaded ${record.originalFilename} (${record.byteSize} bytes) via ${record.storageProvider} storage.`,
      });

      return toSafeMediaDto(record);
    } catch (err) {
      await activeProvider.delete({ storageKey: saved.storageKey }).catch(() => {});
      throw new AppError({
        statusCode: err?.statusCode || 500,
        code: err?.code || 'STORAGE_ERROR',
        message: 'Failed to save uploaded media metadata.',
        failedStage: 'storage',
      });
    }
  }

  async function getMediaContent({ mediaId, workspaceId = 'default' }) {
    const media = mediaRepo.findMediaById(mediaId, workspaceId);
    if (!media || media.status === 'deleted') {
      throw new AppError({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Uploaded media could not be found or was removed.',
      });
    }

    const provider = storageRegistry.getProvider(media.storageProvider);
    const buffer = await provider.readBuffer({
      storageKey: media.storageKey,
      publicUrl: media.publicUrl,
    });

    return {
      buffer,
      mimeType: media.mimeType,
      originalFilename: media.originalFilename,
    };
  }

  async function resolveMediaForPublish({ mediaId, workspaceId = 'default' }) {
    const media = mediaRepo.findMediaById(mediaId, workspaceId);
    if (!media || media.status === 'deleted') {
      throw new AppError({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Uploaded media could not be found or was deleted.',
        failedStage: 'validation',
      });
    }

    const provider = storageRegistry.getProvider(media.storageProvider);
    return {
      media,
      storageProvider: provider,
    };
  }

  function markMediaPublished({ mediaId, workspaceId = 'default' }) {
    const media = mediaRepo.findMediaById(mediaId, workspaceId);
    if (!media || media.status === 'deleted') {
      return null;
    }
    return mediaRepo.updateMediaStatus(mediaId, workspaceId, 'published');
  }

  async function deleteTemporaryMedia({ mediaId, workspaceId = 'default' }) {
    const media = mediaRepo.findMediaById(mediaId, workspaceId);
    if (!media || media.status === 'deleted') {
      throw new AppError({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Uploaded media could not be found or was already removed.',
      });
    }

    if (media.status === 'published') {
      throw new AppError({
        statusCode: 400,
        code: 'MEDIA_ALREADY_PUBLISHED',
        message: 'Media linked to a published post is retained and cannot be deleted.',
      });
    }

    const provider = storageRegistry.getProvider(media.storageProvider);
    // Delete underlying object first so storage errors do not leave orphaned files behind a deleted DB row.
    await provider.delete({ storageKey: media.storageKey });
    mediaRepo.markMediaDeleted(mediaId, workspaceId);

    logService?.record?.({
      platform: 'system',
      mode: config.publishMode,
      operation: 'MEDIA_DELETE',
      method: 'DELETE',
      endpoint: `/api/media/${mediaId}`,
      httpStatus: 200,
      outcome: 'success',
      message: `Removed unused temporary media ${media.originalFilename}.`,
    });

    return { deleted: true, id: mediaId };
  }

  async function cleanupStaleTemporaryMedia({
    workspaceId = null,
    maxAgeHours = config.mediaTempTtlHours,
  } = {}) {
    const olderThanIso = new Date(Date.now() - maxAgeHours * 3600 * 1000).toISOString();
    const staleItems = mediaRepo.listStaleTemporaryMedia({ workspaceId, olderThanIso });

    let cleanedCount = 0;
    let failedCount = 0;

    for (const item of staleItems) {
      try {
        const provider = storageRegistry.getProvider(item.storageProvider);
        await provider.delete({ storageKey: item.storageKey });
        mediaRepo.markMediaDeleted(item.id, item.workspaceId);
        cleanedCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    return {
      scannedCount: staleItems.length,
      cleanedCount,
      failedCount,
    };
  }

  return {
    getClientConfig,
    uploadImage,
    getMediaContent,
    resolveMediaForPublish,
    markMediaPublished,
    deleteTemporaryMedia,
    cleanupStaleTemporaryMedia,
  };
}
