import { isPublicHttpsOrigin } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';

function parseIsoDate(rawValue, fieldName) {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: `${fieldName} is required.`,
      failedStage: 'validation',
    });
  }
  const ts = Date.parse(rawValue.trim());
  if (!Number.isFinite(ts)) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: `${fieldName} must be a valid ISO-8601 date/time string.`,
      failedStage: 'validation',
    });
  }
  return { timestampMs: ts, iso: new Date(ts).toISOString() };
}

function toSafeScheduledPostDto(post) {
  if (!post) {
    return null;
  }
  return {
    ...post,
    previewUrl: post.mediaId ? `/api/media/${post.mediaId}/content` : post.imageUrl || null,
  };
}

/**
 * Coordinates validation, UTC timestamp normalization, CRUD, cancel, and manual retry for scheduled posts.
 */
export function createScheduledPostService({
  config,
  accountRepo,
  historyRepo,
  scheduledPostRepo,
  providerRegistry,
  mediaService,
  logService,
  onTriggerRun = null,
}) {
  async function validateAndResolveInput({
    workspaceId = 'default',
    accountId,
    caption = '',
    mediaId = null,
    imageUrl = '',
    scheduledAt,
    requireFuture = true,
    excludePostId = null,
  }) {
    if (!accountId || typeof accountId !== 'string' || !accountId.trim()) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Target connected account (accountId) is required.',
        failedStage: 'validation',
      });
    }

    const { timestampMs, iso: scheduledAtIso } = parseIsoDate(scheduledAt, 'scheduledAt');
    if (requireFuture && timestampMs <= Date.now()) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Scheduled publish time must be in the future.',
        failedStage: 'validation',
      });
    }

    const record = accountRepo.getAccountWithCredential(accountId.trim(), workspaceId);
    if (!record) {
      throw new AppError({
        statusCode: 404,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Selected account was not found in this workspace.',
        failedStage: 'auth',
      });
    }

    const { account, credential } = record;
    if (account.status !== 'active' || !credential) {
      throw new AppError({
        statusCode: 400,
        code: 'ACCOUNT_NOT_ACTIVE',
        message: `Cannot schedule: account "${account.displayName}" is ${account.status}.`,
        failedStage: 'auth',
      });
    }

    if (config.publishMode === 'live' && account.isMock) {
      throw new AppError({
        statusCode: 400,
        code: 'MOCK_ACCOUNT_IN_LIVE_MODE',
        message: 'Cannot schedule posts to a simulated Mock account while server PUBLISH_MODE=live.',
        failedStage: 'auth',
      });
    }

    const normalizedMediaId = typeof mediaId === 'string' && mediaId.trim() ? mediaId.trim() : null;
    const normalizedImageUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';

    if (normalizedMediaId && normalizedImageUrl) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Provide either an uploaded mediaId or an imageUrl, not both.',
        failedStage: 'validation',
      });
    }

    const provider = providerRegistry.get(account.platform);
    const validation = provider.validatePost({
      mediaId: normalizedMediaId,
      imageUrl: normalizedImageUrl,
      caption,
    });
    if (!validation.valid) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: validation.errors.join(' '),
        failedStage: 'validation',
      });
    }

    let mediaReference = normalizedImageUrl || null;
    if (normalizedMediaId) {
      const resolved = await mediaService.resolveMediaForPublish({
        mediaId: normalizedMediaId,
        workspaceId,
      });

      if (resolved.media.status === 'published') {
        throw new AppError({
          statusCode: 409,
          code: 'DUPLICATE_SUBMISSION',
          message: 'This uploaded media has already been published. Upload a new image before scheduling.',
          failedStage: 'validation',
        });
      }

      if (
        typeof scheduledPostRepo.findActiveByMediaId === 'function' &&
        scheduledPostRepo.findActiveByMediaId(normalizedMediaId, {
          excludeId: excludePostId,
          workspaceId,
        })
      ) {
        throw new AppError({
          statusCode: 409,
          code: 'DUPLICATE_SUBMISSION',
          message:
            'This uploaded media is already attached to another scheduled post. Upload a new image or cancel the existing scheduled post.',
          failedStage: 'validation',
        });
      }

      if (
        config.publishMode === 'live' &&
        account.platform === 'instagram' &&
        !account.isMock &&
        (!resolved.media.isPublicHttps || !isPublicHttpsOrigin(resolved.media.publicUrl))
      ) {
        throw new AppError({
          statusCode: 400,
          code: 'PUBLIC_HTTPS_STORAGE_REQUIRED',
          message:
            'Scheduling Live Instagram image uploads requires public HTTPS media storage (configure Cloudinary, S3, or public MEDIA_PUBLIC_BASE_URL).',
          failedStage: 'validation',
        });
      }

      mediaReference = resolved.media.publicUrl || `upload:${resolved.media.originalFilename}`;
    }

    const validated = validation.value;
    const postType = normalizedMediaId ? 'image_upload' : validated.imageUrl ? 'image_url' : 'text';
    const accountLabel = account.username
      ? `${account.displayName} (@${account.username})`
      : account.displayName;

    return {
      account,
      accountLabel,
      postType,
      caption: validated.caption || '',
      mediaId: normalizedMediaId,
      imageUrl: validated.imageUrl || null,
      mediaReference,
      scheduledAtIso,
    };
  }

  async function schedulePost({
    workspaceId = 'default',
    accountId,
    caption = '',
    mediaId = null,
    imageUrl = '',
    scheduledAt,
    requireFuture = true,
  }) {
    const resolved = await validateAndResolveInput({
      workspaceId,
      accountId,
      caption,
      mediaId,
      imageUrl,
      scheduledAt,
      requireFuture,
    });

    const created = scheduledPostRepo.createScheduledPost({
      workspaceId,
      accountId: resolved.account.id,
      platform: resolved.account.platform,
      accountLabel: resolved.accountLabel,
      postType: resolved.postType,
      caption: resolved.caption,
      mediaId: resolved.mediaId,
      imageUrl: resolved.imageUrl,
      mediaReference: resolved.mediaReference,
      scheduledAt: resolved.scheduledAtIso,
    });

    logService?.addLog({
      platform: resolved.account.platform,
      mode: config.publishMode,
      operation: 'Schedule Post',
      method: 'POST',
      endpoint: '/api/scheduled-posts',
      httpStatus: 201,
      outcome: 'success',
      message: `Scheduled ${resolved.postType} post for ${resolved.accountLabel} at ${resolved.scheduledAtIso}`,
    });

    return toSafeScheduledPostDto(created);
  }

  function listScheduledPosts({
    workspaceId = 'default',
    start,
    end,
    accountId,
    platform,
    status,
    limit,
    offset,
  } = {}) {
    const startIso = start ? parseIsoDate(start, 'start').iso : null;
    const endIso = end ? parseIsoDate(end, 'end').iso : null;

    const posts = scheduledPostRepo.listScheduledPosts({
      workspaceId,
      start: startIso,
      end: endIso,
      accountId: accountId || null,
      platform: platform || null,
      status: status || null,
      limit,
      offset,
    });

    return posts.map(toSafeScheduledPostDto);
  }

  function getScheduledPostDetail(id, workspaceId = 'default') {
    const post = scheduledPostRepo.findById(id, workspaceId);
    if (!post) {
      throw new AppError({
        statusCode: 404,
        code: 'SCHEDULED_POST_NOT_FOUND',
        message: 'Scheduled post was not found.',
      });
    }

    const historyDetail = post.historyId ? historyRepo.getHistoryById(post.historyId, workspaceId) : null;
    return {
      scheduledPost: toSafeScheduledPostDto(post),
      historyRecord: historyDetail?.record || null,
      logs: historyDetail?.logs || [],
    };
  }

  async function updateScheduledPost(id, workspaceId = 'default', patch = {}) {
    const existing = scheduledPostRepo.findById(id, workspaceId);
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'SCHEDULED_POST_NOT_FOUND',
        message: 'Scheduled post was not found.',
      });
    }

    if (existing.status !== 'pending') {
      throw new AppError({
        statusCode: 409,
        code: 'SCHEDULED_POST_LOCKED',
        message: `Only pending scheduled posts can be updated (current status: ${existing.status}).`,
      });
    }

    const nextAccountId = patch.accountId !== undefined ? patch.accountId : existing.accountId;
    const nextCaption = patch.caption !== undefined ? patch.caption : existing.caption;
    const nextScheduledAt = patch.scheduledAt !== undefined ? patch.scheduledAt : existing.scheduledAt;

    let nextMediaId = existing.mediaId;
    let nextImageUrl = existing.imageUrl || '';
    if (patch.mediaId !== undefined) {
      nextMediaId = patch.mediaId;
      if (nextMediaId) nextImageUrl = '';
    }
    if (patch.imageUrl !== undefined) {
      nextImageUrl = patch.imageUrl || '';
      if (nextImageUrl) nextMediaId = null;
    }

    const resolved = await validateAndResolveInput({
      workspaceId,
      accountId: nextAccountId,
      caption: nextCaption,
      mediaId: nextMediaId,
      imageUrl: nextImageUrl,
      scheduledAt: nextScheduledAt,
      requireFuture: patch.requireFuture !== false,
      excludePostId: id,
    });

    const updated = scheduledPostRepo.updatePendingPost(id, workspaceId, {
      accountId: resolved.account.id,
      platform: resolved.account.platform,
      accountLabel: resolved.accountLabel,
      postType: resolved.postType,
      caption: resolved.caption,
      mediaId: resolved.mediaId,
      imageUrl: resolved.imageUrl,
      mediaReference: resolved.mediaReference,
      scheduledAt: resolved.scheduledAtIso,
    });

    if (!updated) {
      throw new AppError({
        statusCode: 409,
        code: 'SCHEDULED_POST_LOCKED',
        message: 'Scheduled post changed state before update could complete.',
      });
    }

    logService?.addLog({
      platform: resolved.account.platform,
      mode: config.publishMode,
      operation: 'Update Scheduled Post',
      method: 'PATCH',
      endpoint: `/api/scheduled-posts/${id}`,
      httpStatus: 200,
      outcome: 'success',
      message: `Updated scheduled post ${id} (scheduledAt: ${resolved.scheduledAtIso})`,
    });

    return toSafeScheduledPostDto(updated);
  }

  function cancelScheduledPost(id, workspaceId = 'default') {
    const existing = scheduledPostRepo.findById(id, workspaceId);
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'SCHEDULED_POST_NOT_FOUND',
        message: 'Scheduled post was not found.',
      });
    }

    if (existing.status !== 'pending') {
      throw new AppError({
        statusCode: 409,
        code: 'SCHEDULED_POST_LOCKED',
        message: `Only pending scheduled posts can be cancelled (current status: ${existing.status}).`,
      });
    }

    const cancelled = scheduledPostRepo.cancelPendingPost(id, workspaceId);
    if (!cancelled) {
      throw new AppError({
        statusCode: 409,
        code: 'SCHEDULED_POST_LOCKED',
        message: 'Scheduled post changed state before cancellation could complete.',
      });
    }

    logService?.addLog({
      platform: cancelled.platform,
      mode: config.publishMode,
      operation: 'Cancel Scheduled Post',
      method: 'POST',
      endpoint: `/api/scheduled-posts/${id}/cancel`,
      httpStatus: 200,
      outcome: 'success',
      message: `Cancelled scheduled post ${id}`,
    });

    return toSafeScheduledPostDto(cancelled);
  }

  async function retryScheduledPost(id, workspaceId = 'default', { scheduledAt = null } = {}) {
    const existing = scheduledPostRepo.findById(id, workspaceId);
    if (!existing) {
      throw new AppError({
        statusCode: 404,
        code: 'SCHEDULED_POST_NOT_FOUND',
        message: 'Scheduled post was not found.',
      });
    }

    if (existing.status !== 'failed') {
      throw new AppError({
        statusCode: 400,
        code: 'INVALID_SCHEDULED_STATE',
        message: `Only failed scheduled posts can be retried (current status: ${existing.status}).`,
      });
    }

    const targetSchedule = scheduledAt || new Date().toISOString();
    await validateAndResolveInput({
      workspaceId,
      accountId: existing.accountId,
      caption: existing.caption,
      mediaId: existing.mediaId,
      imageUrl: existing.imageUrl || '',
      scheduledAt: targetSchedule,
      requireFuture: Boolean(scheduledAt),
      excludePostId: id,
    });

    const requeued = scheduledPostRepo.retryFailedPost(id, workspaceId, new Date(targetSchedule).toISOString());
    if (!requeued) {
      throw new AppError({
        statusCode: 409,
        code: 'SCHEDULED_POST_LOCKED',
        message: 'Scheduled post changed state before retry could be queued.',
      });
    }

    logService?.addLog({
      platform: requeued.platform,
      mode: config.publishMode,
      operation: 'Retry Scheduled Post',
      method: 'POST',
      endpoint: `/api/scheduled-posts/${id}/retry`,
      httpStatus: 200,
      outcome: 'success',
      message: `Re-queued failed scheduled post ${id} for publishing at ${requeued.scheduledAt}`,
    });

    if (!scheduledAt && typeof onTriggerRun === 'function') {
      Promise.resolve(onTriggerRun()).catch(() => {});
    }

    return toSafeScheduledPostDto(requeued);
  }

  return {
    schedulePost,
    listScheduledPosts,
    getScheduledPostDetail,
    updateScheduledPost,
    cancelScheduledPost,
    retryScheduledPost,
  };
}
