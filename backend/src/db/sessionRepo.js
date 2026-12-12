import { randomBytes, randomUUID } from 'node:crypto';

/**
 * Repository for AdminSession and single-use OAuthState records.
 */
export function createSessionRepo(db) {
  const insertSessionStmt = db.prepare(`
    INSERT INTO admin_sessions (id, username, workspace_id, created_at, expires_at)
    VALUES (@id, @username, @workspaceId, @createdAt, @expiresAt)
  `);

  const findSessionStmt = db.prepare(`
    SELECT id, username, workspace_id AS workspaceId, created_at AS createdAt, expires_at AS expiresAt
    FROM admin_sessions
    WHERE id = ?
  `);

  const deleteSessionStmt = db.prepare(`DELETE FROM admin_sessions WHERE id = ?`);

  const insertStateStmt = db.prepare(`
    INSERT INTO oauth_states (state_token, admin_session_id, provider_scope, redirect_after, created_at, expires_at, consumed_at)
    VALUES (@stateToken, @adminSessionId, @providerScope, @redirectAfter, @createdAt, @expiresAt, NULL)
  `);

  const consumeStateStmt = db.prepare(`
    UPDATE oauth_states
    SET consumed_at = @consumedAt
    WHERE state_token = @stateToken
      AND admin_session_id = @adminSessionId
      AND consumed_at IS NULL
      AND expires_at > @now
  `);

  const findStateStmt = db.prepare(`
    SELECT state_token AS stateToken,
           admin_session_id AS adminSessionId,
           provider_scope AS providerScope,
           redirect_after AS redirectAfter,
           created_at AS createdAt,
           expires_at AS expiresAt,
           consumed_at AS consumedAt
    FROM oauth_states
    WHERE state_token = ?
  `);

  function createSession({ username, workspaceId = 'default', ttlMs = 8 * 60 * 60 * 1000 }) {
    const now = Date.now();
    const record = {
      id: randomUUID(),
      username,
      workspaceId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
    };
    insertSessionStmt.run(record);
    return record;
  }

  function getValidSession(sessionId) {
    if (!sessionId) {
      return null;
    }
    const row = findSessionStmt.get(sessionId);
    if (!row) {
      return null;
    }
    if (Date.parse(row.expiresAt) <= Date.now()) {
      deleteSessionStmt.run(sessionId);
      return null;
    }
    return row;
  }

  function deleteSession(sessionId) {
    if (sessionId) {
      deleteSessionStmt.run(sessionId);
    }
  }

  function createOAuthState({
    adminSessionId,
    providerScope = 'meta',
    redirectAfter = '/accounts',
    ttlMs = 10 * 60 * 1000,
  }) {
    const now = Date.now();
    const safeRedirect =
      typeof redirectAfter === 'string' &&
      redirectAfter.startsWith('/') &&
      !redirectAfter.startsWith('//')
        ? redirectAfter
        : '/accounts';

    const record = {
      stateToken: randomBytes(32).toString('hex'),
      adminSessionId,
      providerScope,
      redirectAfter: safeRedirect,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + ttlMs).toISOString(),
    };
    insertStateStmt.run(record);
    return record;
  }

  function consumeOAuthState({ stateToken, adminSessionId }) {
    if (!stateToken || !adminSessionId) {
      return null;
    }
    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      const existing = findStateStmt.get(stateToken);
      if (!existing) {
        return null;
      }
      const res = consumeStateStmt.run({
        consumedAt: now,
        stateToken,
        adminSessionId,
        now,
      });
      if (res.changes !== 1) {
        return null;
      }
      return { ...existing, consumedAt: now };
    });
    return tx();
  }

  return {
    createSession,
    getValidSession,
    deleteSession,
    createOAuthState,
    consumeOAuthState,
  };
}
