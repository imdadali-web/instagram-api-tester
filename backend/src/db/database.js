import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state_token TEXT PRIMARY KEY,
  admin_session_id TEXT NOT NULL,
  provider_scope TEXT NOT NULL,
  redirect_after TEXT NOT NULL DEFAULT '/accounts',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  FOREIGN KEY (admin_session_id) REFERENCES admin_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS connected_accounts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'facebook_page')),
  external_account_id TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('business', 'creator', 'page', 'mock')),
  display_name TEXT NOT NULL,
  username TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'error', 'disconnected')),
  is_mock INTEGER NOT NULL DEFAULT 0 CHECK (is_mock IN (0, 1)),
  granted_scopes TEXT NOT NULL DEFAULT '[]',
  last_error TEXT,
  connected_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, platform, external_account_id)
);

CREATE TABLE IF NOT EXISTS encrypted_credentials (
  account_id TEXT PRIMARY KEY,
  token_kind TEXT NOT NULL CHECK (token_kind IN ('instagram_token', 'facebook_page_token', 'mock_token')),
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  key_version INTEGER NOT NULL DEFAULT 1,
  token_expires_at TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES connected_accounts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS publishing_history (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  account_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  account_label TEXT NOT NULL,
  post_type TEXT NOT NULL CHECK (post_type IN ('image_url', 'image_upload', 'text')),
  caption TEXT NOT NULL DEFAULT '',
  media_reference TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('mock', 'live')),
  is_mock INTEGER NOT NULL DEFAULT 0 CHECK (is_mock IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  creation_id TEXT,
  published_media_id TEXT,
  failed_stage TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES connected_accounts(id)
);

CREATE TABLE IF NOT EXISTS operation_logs (
  id TEXT PRIMARY KEY,
  history_id TEXT,
  platform TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('mock', 'live')),
  operation TEXT NOT NULL,
  method TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success', 'error')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (history_id) REFERENCES publishing_history(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS uploaded_media (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('local', 's3', 'cloudinary')),
  storage_key TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png')),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  preview_url TEXT NOT NULL,
  public_url TEXT,
  is_public_https INTEGER NOT NULL DEFAULT 0 CHECK (is_public_https IN (0, 1)),
  status TEXT NOT NULL CHECK (status IN ('temporary', 'published', 'deleted')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scheduled_posts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'default',
  account_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'facebook_page')),
  account_label TEXT NOT NULL,
  post_type TEXT NOT NULL CHECK (post_type IN ('image_url', 'image_upload', 'text')),
  caption TEXT NOT NULL DEFAULT '',
  media_id TEXT,
  image_url TEXT,
  media_reference TEXT,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled')),
  published_at TEXT,
  history_id TEXT,
  published_media_id TEXT,
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  max_retries INTEGER NOT NULL DEFAULT 2 CHECK (max_retries >= 0),
  next_retry_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES connected_accounts(id)
);

CREATE INDEX IF NOT EXISTS idx_accounts_workspace ON connected_accounts(workspace_id, platform, status);
CREATE INDEX IF NOT EXISTS idx_history_workspace_created ON publishing_history(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_created ON operation_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_logs_history ON operation_logs(history_id);
CREATE INDEX IF NOT EXISTS idx_uploaded_media_workspace_status ON uploaded_media(workspace_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_workspace_due ON scheduled_posts(workspace_id, status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_scheduled_posts_date ON scheduled_posts(workspace_id, scheduled_at);
`;

function ensurePublishingHistoryColumns(db) {
  const columns = db.prepare('PRAGMA table_info(publishing_history)').all();
  const hasMediaId = columns.some((col) => col.name === 'media_id');
  if (!hasMediaId) {
    db.exec('ALTER TABLE publishing_history ADD COLUMN media_id TEXT;');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_history_media_id ON publishing_history(media_id);');
}

/**
 * Opens the SQLite database and runs idempotent V2 schema migrations.
 */
export function openDatabase(databasePath = ':memory:') {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }

  const db = new Database(databasePath);
  if (databasePath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA_SQL);
  ensurePublishingHistoryColumns(db);
  return db;
}
