import { randomUUID } from 'node:crypto';

function mapScheduledRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    accountId: row.accountId,
    platform: row.platform,
    accountLabel: row.accountLabel,
    postType: row.postType,
    caption: row.caption,
    mediaId: row.mediaId || null,
    imageUrl: row.imageUrl || null,
    mediaReference: row.mediaReference || null,
    scheduledAt: row.scheduledAt,
    status: row.status,
    publishedAt: row.publishedAt || null,
    historyId: row.historyId || null,
    publishedMediaId: row.publishedMediaId || null,
    errorMessage: row.errorMessage || null,
    retryCount: Number(row.retryCount || 0),
    maxRetries: Number(row.maxRetries ?? 2),
    nextRetryAt: row.nextRetryAt || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const SELECT_COLUMNS = `
  id,
  workspace_id AS workspaceId,
  account_id AS accountId,
  platform,
  account_label AS accountLabel,
  post_type AS postType,
  caption,
  media_id AS mediaId,
  image_url AS imageUrl,
  media_reference AS mediaReference,
  scheduled_at AS scheduledAt,
  status,
  published_at AS publishedAt,
  history_id AS historyId,
  published_media_id AS publishedMediaId,
  error_message AS errorMessage,
  retry_count AS retryCount,
  max_retries AS maxRetries,
  next_retry_at AS nextRetryAt,
  created_at AS createdAt,
  updated_at AS updatedAt
`;

/**
 * Repository for persistent SQLite scheduled posts, atomic job claiming, and crash recovery.
 */
export function createScheduledPostRepo(db) {
  const insertStmt = db.prepare(`
    INSERT INTO scheduled_posts (
      id, workspace_id, account_id, platform, account_label, post_type,
      caption, media_id, image_url, media_reference, scheduled_at, status,
      published_at, history_id, published_media_id, error_message,
      retry_count, max_retries, next_retry_at, created_at, updated_at
    ) VALUES (
      @id, @workspaceId, @accountId, @platform, @accountLabel, @postType,
      @caption, @mediaId, @imageUrl, @mediaReference, @scheduledAt, @status,
      @publishedAt, @historyId, @publishedMediaId, @errorMessage,
      @retryCount, @maxRetries, @nextRetryAt, @createdAt, @updatedAt
    )
  `);

  const findByIdStmt = db.prepare(`
    SELECT ${SELECT_COLUMNS}
    FROM scheduled_posts
    WHERE id = ? AND workspace_id = ?
  `);

  const findActiveByMediaStmt = db.prepare(`
    SELECT id
    FROM scheduled_posts
    WHERE workspace_id = @workspaceId
      AND media_id = @mediaId
      AND status IN ('pending', 'processing')
      AND (@excludeId IS NULL OR id != @excludeId)
    LIMIT 1
  `);

  const countByStatusStmt = db.prepare(`
    SELECT status, COUNT(*) AS count
    FROM scheduled_posts
    WHERE workspace_id = ?
    GROUP BY status
  `);

  const listDueStmt = db.prepare(`
    SELECT ${SELECT_COLUMNS}
    FROM scheduled_posts
    WHERE status = 'pending'
      AND (
        (next_retry_at IS NULL AND scheduled_at <= @nowIso)
        OR (next_retry_at IS NOT NULL AND next_retry_at <= @nowIso)
      )
    ORDER BY scheduled_at ASC
    LIMIT @limit
  `);

  const claimStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = 'processing',
        updated_at = @updatedAt
    WHERE id = @id AND status = 'pending'
  `);

  const markPublishedStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = 'published',
        published_at = @publishedAt,
        history_id = @historyId,
        published_media_id = @publishedMediaId,
        error_message = NULL,
        next_retry_at = NULL,
        updated_at = @updatedAt
    WHERE id = @id
  `);

  const markRetryOrFailedStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = @status,
        retry_count = @retryCount,
        next_retry_at = @nextRetryAt,
        error_message = @errorMessage,
        history_id = COALESCE(@historyId, history_id),
        updated_at = @updatedAt
    WHERE id = @id
  `);

  const updatePendingStmt = db.prepare(`
    UPDATE scheduled_posts
    SET account_id = @accountId,
        platform = @platform,
        account_label = @accountLabel,
        post_type = @postType,
        caption = @caption,
        media_id = @mediaId,
        image_url = @imageUrl,
        media_reference = @mediaReference,
        scheduled_at = @scheduledAt,
        updated_at = @updatedAt
    WHERE id = @id AND workspace_id = @workspaceId AND status = 'pending'
  `);

  const cancelPendingStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = 'cancelled',
        next_retry_at = NULL,
        updated_at = ?
    WHERE id = ? AND workspace_id = ? AND status = 'pending'
  `);

  const resetForManualRetryStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = 'pending',
        scheduled_at = @scheduledAt,
        error_message = NULL,
        next_retry_at = NULL,
        retry_count = 0,
        updated_at = @updatedAt
    WHERE id = @id AND workspace_id = @workspaceId AND status = 'failed'
  `);

  const recoverStaleProcessingStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = 'failed',
        error_message = 'Server restarted while publishing was in progress. Inspect Publishing History and retry if it did not publish.',
        next_retry_at = NULL,
        updated_at = ?
    WHERE status = 'processing'
  `);

  const recoverExpiredLocksStmt = db.prepare(`
    UPDATE scheduled_posts
    SET status = 'failed',
        error_message = 'Publishing lock expired after timeout without provider confirmation. Inspect Publishing History and retry if it did not publish.',
        next_retry_at = NULL,
        updated_at = @updatedAt
    WHERE status = 'processing'
      AND updated_at <= @cutoffIso
  `);

  function createScheduledPost({
    id = randomUUID(),
    workspaceId = 'default',
    accountId,
    platform,
    accountLabel,
    postType,
    caption = '',
    mediaId = null,
    imageUrl = null,
    mediaReference = null,
    scheduledAt,
    maxRetries = 2,
  }) {
    const now = new Date().toISOString();
    insertStmt.run({
      id,
      workspaceId,
      accountId,
      platform,
      accountLabel,
      postType,
      caption,
      mediaId,
      imageUrl,
      mediaReference,
      scheduledAt,
      status: 'pending',
      publishedAt: null,
      historyId: null,
      publishedMediaId: null,
      errorMessage: null,
      retryCount: 0,
      maxRetries,
      nextRetryAt: null,
      createdAt: now,
      updatedAt: now,
    });
    return mapScheduledRow(findByIdStmt.get(id, workspaceId));
  }

  function findById(id, workspaceId = 'default') {
    return mapScheduledRow(findByIdStmt.get(id, workspaceId));
  }

  function findActiveByMediaId(mediaId, { excludeId = null, workspaceId = 'default' } = {}) {
    if (!mediaId) return null;
    return findActiveByMediaStmt.get({ workspaceId, mediaId, excludeId }) || null;
  }

  function getStatusSummary(workspaceId = 'default') {
    const summary = { pending: 0, processing: 0, published: 0, failed: 0, cancelled: 0 };
    for (const row of countByStatusStmt.all(workspaceId)) {
      if (Object.hasOwn(summary, row.status)) {
        summary[row.status] = Number(row.count || 0);
      }
    }
    return summary;
  }

  function listScheduledPosts({
    workspaceId = 'default',
    start = null,
    end = null,
    accountId = null,
    platform = null,
    status = null,
    limit = 200,
    offset = 0,
  } = {}) {
    const clauses = ['workspace_id = ?'];
    const values = [workspaceId];

    if (start) {
      clauses.push('scheduled_at >= ?');
      values.push(start);
    }
    if (end) {
      clauses.push('scheduled_at <= ?');
      values.push(end);
    }
    if (accountId) {
      clauses.push('account_id = ?');
      values.push(accountId);
    }
    if (platform) {
      clauses.push('platform = ?');
      values.push(platform);
    }
    if (status) {
      clauses.push('status = ?');
      values.push(status);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    const rows = db
      .prepare(
        `SELECT ${SELECT_COLUMNS}
         FROM scheduled_posts
         WHERE ${clauses.join(' AND ')}
         ORDER BY scheduled_at ASC
         LIMIT ? OFFSET ?`
      )
      .all(...values, safeLimit, safeOffset);

    return rows.map(mapScheduledRow);
  }

  function listDuePosts({ nowIso = new Date().toISOString(), limit = 20 } = {}) {
    return listDueStmt.all({ nowIso, limit }).map(mapScheduledRow);
  }

  const claimForProcessingTx = db.transaction((id) => {
    const info = claimStmt.run({ id, updatedAt: new Date().toISOString() });
    return info.changes === 1;
  });

  function claimForProcessing(id) {
    return claimForProcessingTx(id);
  }

  function markPublished(id, { publishedAt = new Date().toISOString(), historyId = null, publishedMediaId = null } = {}) {
    markPublishedStmt.run({
      id,
      publishedAt,
      historyId,
      publishedMediaId,
      updatedAt: new Date().toISOString(),
    });
  }

  function markRetryOrFailed(id, { status, retryCount, nextRetryAt = null, errorMessage, historyId = null }) {
    markRetryOrFailedStmt.run({
      id,
      status,
      retryCount,
      nextRetryAt,
      errorMessage,
      historyId,
      updatedAt: new Date().toISOString(),
    });
  }

  const updatePendingTx = db.transaction((id, workspaceId, fields) => {
    const info = updatePendingStmt.run({
      id,
      workspaceId,
      ...fields,
      updatedAt: new Date().toISOString(),
    });
    if (info.changes === 0) {
      return null;
    }
    return findById(id, workspaceId);
  });

  function updatePendingPost(id, workspaceId = 'default', fields) {
    return updatePendingTx(id, workspaceId, fields);
  }

  const cancelPendingTx = db.transaction((id, workspaceId) => {
    const info = cancelPendingStmt.run(new Date().toISOString(), id, workspaceId);
    if (info.changes === 0) {
      return null;
    }
    return findById(id, workspaceId);
  });

  function cancelPendingPost(id, workspaceId = 'default') {
    return cancelPendingTx(id, workspaceId);
  }

  const retryFailedTx = db.transaction((id, workspaceId, scheduledAt) => {
    const info = resetForManualRetryStmt.run({
      id,
      workspaceId,
      scheduledAt,
      updatedAt: new Date().toISOString(),
    });
    if (info.changes === 0) {
      return null;
    }
    return findById(id, workspaceId);
  });

  function retryFailedPost(id, workspaceId = 'default', scheduledAt = new Date().toISOString()) {
    return retryFailedTx(id, workspaceId, scheduledAt);
  }

  function recoverStaleProcessingJobs() {
    const info = recoverStaleProcessingStmt.run(new Date().toISOString());
    return info.changes;
  }

  const recoverExpiredLocksTx = db.transaction((cutoffIso, updatedAt) => {
    const info = recoverExpiredLocksStmt.run({ cutoffIso, updatedAt });
    return info.changes;
  });

  function recoverExpiredProcessingLocks({ maxAgeMs = 300000, nowMs = Date.now() } = {}) {
    const safeAge = Math.max(1000, Number(maxAgeMs) || 300000);
    const updatedAt = new Date(nowMs).toISOString();
    const cutoffIso = new Date(nowMs - safeAge).toISOString();
    return recoverExpiredLocksTx(cutoffIso, updatedAt);
  }

  return {
    createScheduledPost,
    findById,
    findActiveByMediaId,
    getStatusSummary,
    listScheduledPosts,
    listDuePosts,
    claimForProcessing,
    markPublished,
    markRetryOrFailed,
    updatePendingPost,
    cancelPendingPost,
    retryFailedPost,
    recoverStaleProcessingJobs,
    recoverExpiredProcessingLocks,
  };
}
