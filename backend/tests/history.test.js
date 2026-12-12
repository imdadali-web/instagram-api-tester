import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

function startTestServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function loginAsAdmin(baseUrl) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
  });
  return res.headers.get('set-cookie')?.split(';')[0] || '';
}

test('Publishing History persists across DB reopen, supports filters & read-only details, and blocks edit/delete', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-tester-hist-'));
  const dbFile = path.join(tempDir, 'test.db');
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  const sharedSecrets = {
    PUBLISH_MODE: 'mock',
    DATABASE_PATH: dbFile,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  };

  let createdHistoryId;
  const app1 = createApp({ config: loadConfig(sharedSecrets) });
  const srv1 = await startTestServer(app1);
  try {
    const cookie = await loginAsAdmin(srv1.baseUrl);
    const connRes = await fetch(`${srv1.baseUrl}/api/oauth/mock/connect`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ platform: 'instagram', displayName: 'Mock IG Persisted' }),
    });
    const { data: connData } = await connRes.json();

    const pubRes = await fetch(`${srv1.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        accountId: connData.account.id,
        imageUrl: 'https://example.com/persisted.jpg',
        caption: 'Persisted caption',
      }),
    });
    const pubJson = await pubRes.json();
    createdHistoryId = pubJson.data.historyRecord.id;
  } finally {
    await srv1.close();
    app1.locals.db.close();
  }

  // Re-open database in a fresh app instance to verify persistence across restarts
  const app2 = createApp({ config: loadConfig(sharedSecrets) });
  const srv2 = await startTestServer(app2);
  try {
    const unauth = await fetch(`${srv2.baseUrl}/api/history`);
    assert.equal(unauth.status, 401);

    const cookie = await loginAsAdmin(srv2.baseUrl);
    const listRes = await fetch(`${srv2.baseUrl}/api/history?platform=instagram&status=success`, {
      headers: { Cookie: cookie },
    });
    const listJson = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listJson.data.records.length, 1);
    assert.equal(listJson.data.records[0].id, createdHistoryId);
    assert.equal(listJson.data.records[0].isMock, true);

    const detailRes = await fetch(`${srv2.baseUrl}/api/history/${createdHistoryId}`, {
      headers: { Cookie: cookie },
    });
    const detailJson = await detailRes.json();
    assert.equal(detailRes.status, 200);
    assert.equal(detailJson.data.record.caption, 'Persisted caption');
    assert.equal(detailJson.data.logs.length, 2);

    // Ensure no edit or delete routes exist on history
    const delRes = await fetch(`${srv2.baseUrl}/api/history/${createdHistoryId}`, {
      method: 'DELETE',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(delRes.status, 404);
  } finally {
    await srv2.close();
    app2.locals.db.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
