import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, replaceAdminPasswordHash } from '../scripts/reset-admin-password.js';
import { openDatabase } from '../src/db/database.js';
import { createSessionRepo } from '../src/db/sessionRepo.js';
import { createAdminAuthService } from '../src/services/adminAuthService.js';
import { loadConfig } from '../src/config/env.js';

test('replaceAdminPasswordHash updates only ADMIN_PASSWORD_HASH and preserves SESSION_SECRET & TOKEN_ENCRYPTION_KEY', () => {
  const originalEnv = [
    'PORT=5000',
    'ADMIN_USERNAME=admin',
    'ADMIN_PASSWORD_HASH=old_salt:old_hash',
    'SESSION_SECRET=keep_this_session_secret_123456',
    'TOKEN_ENCRYPTION_KEY=keep_this_encryption_key_abcdef',
    'PUBLISH_MODE=mock',
    '',
  ].join('\r\n');

  const newHash = hashPassword('NewStrongPass!2026');
  const updated = replaceAdminPasswordHash(originalEnv, newHash);

  assert.ok(updated.includes(`ADMIN_PASSWORD_HASH=${newHash}`));
  assert.ok(updated.includes('SESSION_SECRET=keep_this_session_secret_123456'));
  assert.ok(updated.includes('TOKEN_ENCRYPTION_KEY=keep_this_encryption_key_abcdef'));
  assert.equal(updated.includes('old_salt:old_hash'), false);
  assert.ok(updated.includes('\r\n'));
});

test('hashPassword output authenticates cleanly through adminAuthService', () => {
  const newHash = hashPassword('MyResetPassword#99');
  const db = openDatabase(':memory:');
  try {
    const config = loadConfig({
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD_HASH: newHash,
      DATABASE_PATH: ':memory:',
    });
    const authService = createAdminAuthService({
      config,
      sessionRepo: createSessionRepo(db),
    });

    const session = authService.login({ username: 'admin', password: 'MyResetPassword#99' });
    assert.equal(session.username, 'admin');
    assert.throws(() => authService.login({ username: 'admin', password: 'wrong-password' }));
  } finally {
    db.close();
  }
});
