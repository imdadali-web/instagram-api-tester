import { randomUUID } from 'node:crypto';

function mapHistoryRow(row) {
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
    mediaReference: row.mediaReference || null,
    mediaId: row.mediaId || null,
    mode: row.mode,
    isMock: Boolean(row.isMock),
    status: row.status,
    creationId: row.creationId || null,
    publishedMediaId: row.publishedMediaId || null,
    failedStage: row.failedStage || null,
    errorMessage: row.errorMessage || null,
    createdAt: row.createdAt,
  };
}

/**
 * Repository for read-only PublishingHistoryRecord and OperationLogEntry persistence.
 */
export function createHistoryRepo(db) {
  const insertHistoryStmt = db.prepare(`
    INSERT INTO publishing_history (
      id, workspace_id, account_id, platform, account_label, post_type,
      caption, media_reference, media_id, mode, is_mock, status, creation_id,
      published_media_id, failed_stage, error_message, created_at
    ) VALUES (
      @id, @workspaceId, @accountId, @platform, @accountLabel, @postType,
      @caption, @mediaReference, @mediaId, @mode, @isMock, @status, @creationId,
      @publishedMediaId, @failedStage, @errorMessage, @createdAt
    )
  `);

  const findHistoryByIdStmt = db.prepare(`
    SELECT id, workspace_id AS workspaceId, account_id AS accountId, platform,
           account_label AS accountLabel, post_type AS postType, caption,
           media_reference AS mediaReference, media_id AS mediaId, mode, is_mock AS isMock, status,
           creation_id AS creationId, published_media_id AS publishedMediaId,
           failed_stage AS failedStage, error_message AS errorMessage, created_at AS createdAt
    FROM publishing_history
    WHERE id = ? AND workspace_id = ?
  `);

  const insertLogStmt = db.prepare(`
    INSERT INTO operation_logs (
      id, history_id, platform, mode, operation, method, endpoint, http_status, outcome, message, created_at
    ) VALUES (
      @id, @historyId, @platform, @mode, @operation, @method, @endpoint, @httpStatus, @outcome, @message, @createdAt
    )
  `);

  const selectLogsByHistoryStmt = db.prepare(`
    SELECT id, history_id AS historyId, platform, mode, operation, method, endpoint,
           http_status AS httpStatus, outcome, message, created_at AS createdAt
    FROM operation_logs
    WHERE history_id = ?
    ORDER BY created_at ASC
  `);

  const selectRecentLogsStmt = db.prepare(`
    SELECT id, history_id AS historyId, platform, mode, operation, method, endpoint,
           http_status AS httpStatus, outcome, message, created_at AS createdAt
    FROM operation_logs
    ORDER BY created_at DESC
    LIMIT ?
  `);

  const clearLogsStmt = db.prepare(`DELETE FROM operation_logs`);

  function createHistoryRecord({
    id = randomUUID(),
    workspaceId = 'default',
    accountId,
    platform,
    accountLabel,
    postType,
    caption = '',
    mediaReference = null,
    mediaId = null,
    mode,
    isMock,
    status,
    creationId = null,
    publishedMediaId = null,
    failedStage = null,
    errorMessage = null,
  }) {
    const record = {
      id,
      workspaceId,
      accountId,
      platform,
      accountLabel,
      postType,
      caption,
      mediaReference,
      mediaId,
      mode,
      isMock: isMock ? 1 : 0,
      status,
      creationId,
      publishedMediaId,
      failedStage,
      errorMessage,
      createdAt: new Date().toISOString(),
    };
    insertHistoryStmt.run(record);
    return mapHistoryRow(findHistoryByIdStmt.get(id, workspaceId));
  }

  function listHistory({ workspaceId = 'default', platform, accountId, status, limit = 50, offset = 0 } = {}) {
    const clauses = ['workspace_id = ?'];
    const values = [workspaceId];
    if (platform) {
      clauses.push('platform = ?');
      values.push(platform);
    }
    if (accountId) {
      clauses.push('account_id = ?');
      values.push(accountId);
    }
    if (status) {
      clauses.push('status = ?');
      values.push(status);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    const rows = db
      .prepare(
        `SELECT id, workspace_id AS workspaceId, account_id AS accountId, platform,
                account_label AS accountLabel, post_type AS postType, caption,
                media_reference AS mediaReference, media_id AS mediaId, mode, is_mock AS isMock, status,
                creation_id AS creationId, published_media_id AS publishedMediaId,
                failed_stage AS failedStage, error_message AS errorMessage, created_at AS createdAt
         FROM publishing_history
         WHERE ${clauses.join(' AND ')}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`
      )
      .all(...values, safeLimit, safeOffset);

    return rows.map(mapHistoryRow);
  }

  function getHistoryById(id, workspaceId = 'default') {
    const record = mapHistoryRow(findHistoryByIdStmt.get(id, workspaceId));
    if (!record) {
      return null;
    }
    const logs = selectLogsByHistoryStmt.all(id);
    return { record, logs };
  }

  function addLogEntry({
    id = randomUUID(),
    historyId = null,
    platform = 'system',
    mode = 'mock',
    operation,
    method = 'POST',
    endpoint = '/',
    httpStatus = 0,
    outcome = 'success',
    message = '',
  }) {
    const entry = {
      id,
      historyId,
      platform,
      mode,
      operation,
      method,
      endpoint,
      httpStatus,
      outcome,
      message,
      createdAt: new Date().toISOString(),
    };
    insertLogStmt.run(entry);
    return entry;
  }

  function listRecentLogs(limit = 100) {
    return selectRecentLogsStmt.all(limit).reverse();
  }

  function clearAllLogs() {
    clearLogsStmt.run();
  }

  const linkLogStmt = db.prepare(`UPDATE operation_logs SET history_id = ? WHERE id = ?`);

  function linkLogsToHistory(logIds = [], historyId) {
    if (!historyId || !Array.isArray(logIds) || logIds.length === 0) {
      return;
    }
    const tx = db.transaction(() => {
      for (const logId of logIds) {
        linkLogStmt.run(historyId, logId);
      }
    });
    tx();
  }

  return {
    createHistoryRecord,
    listHistory,
    getHistoryById,
    addLogEntry,
    linkLogsToHistory,
    listRecentLogs,
    clearAllLogs,
  };
}
