function mapMediaRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    storageProvider: row.storageProvider,
    storageKey: row.storageKey,
    storedFilename: row.storedFilename,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    previewUrl: row.previewUrl,
    publicUrl: row.publicUrl || null,
    isPublicHttps: Boolean(row.isPublicHttps),
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Repository for UploadedMedia metadata persistence and temporary-upload lifecycle queries.
 */
export function createMediaRepo(db) {
  const insertStmt = db.prepare(`
    INSERT INTO uploaded_media (
      id, workspace_id, storage_provider, storage_key, stored_filename,
      original_filename, mime_type, byte_size, preview_url, public_url,
      is_public_https, status, created_at, updated_at
    ) VALUES (
      @id, @workspaceId, @storageProvider, @storageKey, @storedFilename,
      @originalFilename, @mimeType, @byteSize, @previewUrl, @publicUrl,
      @isPublicHttps, @status, @createdAt, @updatedAt
    )
  `);

  const findByIdStmt = db.prepare(`
    SELECT id, workspace_id AS workspaceId, storage_provider AS storageProvider,
           storage_key AS storageKey, stored_filename AS storedFilename,
           original_filename AS originalFilename, mime_type AS mimeType,
           byte_size AS byteSize, preview_url AS previewUrl, public_url AS publicUrl,
           is_public_https AS isPublicHttps, status, created_at AS createdAt,
           updated_at AS updatedAt
    FROM uploaded_media
    WHERE id = ? AND workspace_id = ?
  `);

  const updateStatusStmt = db.prepare(`
    UPDATE uploaded_media
    SET status = @status,
        public_url = COALESCE(@publicUrl, public_url),
        is_public_https = COALESCE(@isPublicHttps, is_public_https),
        updated_at = @updatedAt
    WHERE id = @id AND workspace_id = @workspaceId
  `);

  const markDeletedStmt = db.prepare(`
    UPDATE uploaded_media
    SET status = 'deleted',
        updated_at = ?
    WHERE id = ? AND workspace_id = ? AND status != 'deleted'
  `);

  const selectStaleTemporaryStmt = db.prepare(`
    SELECT id, workspace_id AS workspaceId, storage_provider AS storageProvider,
           storage_key AS storageKey, stored_filename AS storedFilename,
           original_filename AS originalFilename, mime_type AS mimeType,
           byte_size AS byteSize, preview_url AS previewUrl, public_url AS publicUrl,
           is_public_https AS isPublicHttps, status, created_at AS createdAt,
           updated_at AS updatedAt
    FROM uploaded_media
    WHERE status = 'temporary'
      AND created_at < ?
      AND id NOT IN (
        SELECT media_id FROM scheduled_posts
        WHERE media_id IS NOT NULL AND status IN ('pending', 'processing')
      )
    ORDER BY created_at ASC
  `);

  const selectStaleTemporaryWorkspaceStmt = db.prepare(`
    SELECT id, workspace_id AS workspaceId, storage_provider AS storageProvider,
           storage_key AS storageKey, stored_filename AS storedFilename,
           original_filename AS originalFilename, mime_type AS mimeType,
           byte_size AS byteSize, preview_url AS previewUrl, public_url AS publicUrl,
           is_public_https AS isPublicHttps, status, created_at AS createdAt,
           updated_at AS updatedAt
    FROM uploaded_media
    WHERE status = 'temporary'
      AND workspace_id = ?
      AND created_at < ?
      AND id NOT IN (
        SELECT media_id FROM scheduled_posts
        WHERE media_id IS NOT NULL AND status IN ('pending', 'processing')
      )
    ORDER BY created_at ASC
  `);

  function createMediaRecord({
    id,
    workspaceId = 'default',
    storageProvider,
    storageKey,
    storedFilename,
    originalFilename,
    mimeType,
    byteSize,
    previewUrl,
    publicUrl = null,
    isPublicHttps = false,
    status = 'temporary',
  }) {
    const now = new Date().toISOString();
    insertStmt.run({
      id,
      workspaceId,
      storageProvider,
      storageKey,
      storedFilename,
      originalFilename,
      mimeType,
      byteSize,
      previewUrl,
      publicUrl,
      isPublicHttps: isPublicHttps ? 1 : 0,
      status,
      createdAt: now,
      updatedAt: now,
    });
    return mapMediaRow(findByIdStmt.get(id, workspaceId));
  }

  function findMediaById(id, workspaceId = 'default') {
    return mapMediaRow(findByIdStmt.get(id, workspaceId));
  }

  function updateMediaStatus(id, workspaceId = 'default', status, { publicUrl = null, isPublicHttps = null } = {}) {
    updateStatusStmt.run({
      id,
      workspaceId,
      status,
      publicUrl,
      isPublicHttps: typeof isPublicHttps === 'boolean' ? (isPublicHttps ? 1 : 0) : null,
      updatedAt: new Date().toISOString(),
    });
    return findMediaById(id, workspaceId);
  }

  function markMediaDeleted(id, workspaceId = 'default') {
    markDeletedStmt.run(new Date().toISOString(), id, workspaceId);
    return findMediaById(id, workspaceId);
  }

  function listStaleTemporaryMedia({ workspaceId = null, olderThanIso }) {
    const rows = workspaceId
      ? selectStaleTemporaryWorkspaceStmt.all(workspaceId, olderThanIso)
      : selectStaleTemporaryStmt.all(olderThanIso);
    return rows.map(mapMediaRow);
  }

  return {
    createMediaRecord,
    findMediaById,
    updateMediaStatus,
    markMediaDeleted,
    listStaleTemporaryMedia,
  };
}
