import { randomUUID } from 'node:crypto';

function mapAccountRow(row) {
  if (!row) {
    return null;
  }
  let grantedScopes = [];
  try {
    grantedScopes = JSON.parse(row.grantedScopes || '[]');
  } catch {
    grantedScopes = [];
  }
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    platform: row.platform,
    externalAccountId: row.externalAccountId,
    accountType: row.accountType,
    displayName: row.displayName,
    username: row.username || null,
    status: row.status,
    isMock: Boolean(row.isMock),
    grantedScopes,
    lastError: row.lastError || null,
    connectedAt: row.connectedAt,
    updatedAt: row.updatedAt,
    tokenExpiresAt: row.tokenExpiresAt || null,
  };
}

/**
 * Repository for ConnectedAccount and EncryptedCredential persistence.
 * Public read methods never return ciphertext, iv, or authTag.
 */
export function createAccountRepo(db) {
  const selectCols = `
    a.id,
    a.workspace_id AS workspaceId,
    a.platform,
    a.external_account_id AS externalAccountId,
    a.account_type AS accountType,
    a.display_name AS displayName,
    a.username,
    a.status,
    a.is_mock AS isMock,
    a.granted_scopes AS grantedScopes,
    a.last_error AS lastError,
    a.connected_at AS connectedAt,
    a.updated_at AS updatedAt,
    c.token_expires_at AS tokenExpiresAt
  `;

  const findByIdStmt = db.prepare(`
    SELECT ${selectCols}
    FROM connected_accounts a
    LEFT JOIN encrypted_credentials c ON c.account_id = a.id
    WHERE a.id = ? AND a.workspace_id = ?
  `);

  const findExistingUniqueStmt = db.prepare(`
    SELECT id FROM connected_accounts
    WHERE workspace_id = ? AND platform = ? AND external_account_id = ?
  `);

  const insertAccountStmt = db.prepare(`
    INSERT INTO connected_accounts (
      id, workspace_id, platform, external_account_id, account_type,
      display_name, username, status, is_mock, granted_scopes,
      last_error, connected_at, updated_at
    ) VALUES (
      @id, @workspaceId, @platform, @externalAccountId, @accountType,
      @displayName, @username, @status, @isMock, @grantedScopes,
      @lastError, @connectedAt, @updatedAt
    )
  `);

  const updateAccountStmt = db.prepare(`
    UPDATE connected_accounts
    SET account_type = @accountType,
        display_name = @displayName,
        username = @username,
        status = @status,
        is_mock = @isMock,
        granted_scopes = @grantedScopes,
        last_error = @lastError,
        updated_at = @updatedAt
    WHERE id = @id AND workspace_id = @workspaceId
  `);

  const upsertCredentialStmt = db.prepare(`
    INSERT INTO encrypted_credentials (
      account_id, token_kind, ciphertext, iv, auth_tag, key_version, token_expires_at, updated_at
    ) VALUES (
      @accountId, @tokenKind, @ciphertext, @iv, @authTag, @keyVersion, @tokenExpiresAt, @updatedAt
    )
    ON CONFLICT(account_id) DO UPDATE SET
      token_kind = excluded.token_kind,
      ciphertext = excluded.ciphertext,
      iv = excluded.iv,
      auth_tag = excluded.auth_tag,
      key_version = excluded.key_version,
      token_expires_at = excluded.token_expires_at,
      updated_at = excluded.updated_at
  `);

  const findCredentialStmt = db.prepare(`
    SELECT account_id AS accountId,
           token_kind AS tokenKind,
           ciphertext,
           iv,
           auth_tag AS authTag,
           key_version AS keyVersion,
           token_expires_at AS tokenExpiresAt,
           updated_at AS updatedAt
    FROM encrypted_credentials
    WHERE account_id = ?
  `);

  const updateStatusStmt = db.prepare(`
    UPDATE connected_accounts
    SET status = @status, last_error = @lastError, updated_at = @updatedAt
    WHERE id = @id AND workspace_id = @workspaceId
  `);

  const deleteCredentialStmt = db.prepare(`DELETE FROM encrypted_credentials WHERE account_id = ?`);

  function upsertAccountWithCredential({
    workspaceId = 'default',
    platform,
    externalAccountId,
    accountType,
    displayName,
    username = null,
    status = 'active',
    isMock = false,
    grantedScopes = [],
    lastError = null,
    credential,
  }) {
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      const existing = findExistingUniqueStmt.get(workspaceId, platform, externalAccountId);
      const id = existing ? existing.id : randomUUID();
      const params = {
        id,
        workspaceId,
        platform,
        externalAccountId,
        accountType,
        displayName,
        username,
        status,
        isMock: isMock ? 1 : 0,
        grantedScopes: JSON.stringify(grantedScopes),
        lastError,
        connectedAt: now,
        updatedAt: now,
      };

      if (existing) {
        updateAccountStmt.run(params);
      } else {
        insertAccountStmt.run(params);
      }

      if (credential) {
        upsertCredentialStmt.run({
          accountId: id,
          tokenKind: credential.tokenKind,
          ciphertext: credential.ciphertext,
          iv: credential.iv,
          authTag: credential.authTag,
          keyVersion: credential.keyVersion || 1,
          tokenExpiresAt: credential.tokenExpiresAt || null,
          updatedAt: now,
        });
      }

      return mapAccountRow(findByIdStmt.get(id, workspaceId));
    });

    return tx();
  }

  function listAccounts({ workspaceId = 'default', platform, status } = {}) {
    const clauses = ['a.workspace_id = ?'];
    const values = [workspaceId];
    if (platform) {
      clauses.push('a.platform = ?');
      values.push(platform);
    }
    if (status) {
      clauses.push('a.status = ?');
      values.push(status);
    }

    const sql = `
      SELECT ${selectCols}
      FROM connected_accounts a
      LEFT JOIN encrypted_credentials c ON c.account_id = a.id
      WHERE ${clauses.join(' AND ')}
      ORDER BY a.updated_at DESC
    `;
    return db.prepare(sql).all(...values).map(mapAccountRow);
  }

  function getAccountById(id, workspaceId = 'default') {
    return mapAccountRow(findByIdStmt.get(id, workspaceId));
  }

  function getAccountWithCredential(id, workspaceId = 'default') {
    const account = getAccountById(id, workspaceId);
    if (!account) {
      return null;
    }
    const credential = findCredentialStmt.get(id) || null;
    return { account, credential };
  }

  function updateAccountStatus(id, workspaceId, { status, lastError = null }) {
    updateStatusStmt.run({
      id,
      workspaceId,
      status,
      lastError,
      updatedAt: new Date().toISOString(),
    });
    return getAccountById(id, workspaceId);
  }

  function disconnectAccount(id, workspaceId = 'default') {
    const tx = db.transaction(() => {
      deleteCredentialStmt.run(id);
      updateStatusStmt.run({
        id,
        workspaceId,
        status: 'disconnected',
        lastError: null,
        updatedAt: new Date().toISOString(),
      });
      return getAccountById(id, workspaceId);
    });
    return tx();
  }

  return {
    upsertAccountWithCredential,
    listAccounts,
    getAccountById,
    getAccountWithCredential,
    updateAccountStatus,
    disconnectAccount,
  };
}
