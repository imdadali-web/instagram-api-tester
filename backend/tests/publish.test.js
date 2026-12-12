import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

function makeTestEnv(overrides = {}) {
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  return {
    PUBLISH_MODE: 'live',
    DATABASE_PATH: ':memory:',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    META_API_BASE_URL: 'https://graph.facebook.com/v27.0',
    ...overrides,
  };
}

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

async function loginAndGetSeededIgAccount(baseUrl) {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
  });
  const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] || '';
  const accRes = await fetch(`${baseUrl}/api/accounts?platform=instagram`, {
    headers: { Cookie: cookie },
  });
  const accJson = await accRes.json();
  return { cookie, accountId: accJson.data.accounts[0]?.id };
}

test('V1 regression: live two-stage IG publishing calls /media then /media_publish and returns publishedMediaId without leaking token', async () => {
  const secretToken = 'SECRET_TEST_TOKEN_DO_NOT_LEAK_12345';
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body, auth: init.headers.Authorization });
    if (url.endsWith('/media')) {
      return new Response(JSON.stringify({ id: 'creation_111' }), { status: 200 });
    }
    if (url.includes('/creation_111?fields=status_code')) {
      return new Response(JSON.stringify({ id: 'creation_111', status_code: 'FINISHED' }), { status: 200 });
    }
    if (url.endsWith('/media_publish')) {
      return new Response(JSON.stringify({ id: 'media_999' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(
    makeTestEnv({
      IG_USER_ID: '17841400001',
      META_ACCESS_TOKEN: secretToken,
    })
  );

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const { cookie, accountId } = await loginAndGetSeededIgAccount(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        accountId,
        imageUrl: 'https://example.com/pic.jpg',
        caption: 'Hello IG',
      }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 200);
    assert.equal(json.success, true);
    assert.equal(json.data.result.mode, 'live');
    assert.equal(json.data.result.isMock, false);
    assert.equal(json.data.result.published, true);
    assert.equal(json.data.result.creationId, 'creation_111');
    assert.equal(json.data.result.publishedMediaId, 'media_999');
    assert.equal(calls.length, 3);
    assert.equal(calls[0].url, 'https://graph.facebook.com/v27.0/17841400001/media');
    assert.equal(calls[1].url, 'https://graph.facebook.com/v27.0/creation_111?fields=status_code');
    assert.equal(calls[2].url, 'https://graph.facebook.com/v27.0/17841400001/media_publish');
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.logs.length, 3);
    assert.equal(json.logs[0].operation, 'Create Media Container');
    assert.equal(json.logs[1].operation, 'Check Media Container Status');
    assert.equal(json.logs[2].operation, 'Publish Media Container');
  } finally {
    await srv.close();
  }
});

test('V1 regression: Stage 1 failure aborts Stage 2 and redacts any secret echoed in error', async () => {
  const secretToken = 'SECRET_TEST_TOKEN_STAGE1_ERR';
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return new Response(
      JSON.stringify({ error: { message: `Invalid image URL for token ${secretToken}` } }),
      { status: 400 }
    );
  };

  const config = loadConfig(
    makeTestEnv({
      IG_USER_ID: '17841400001',
      META_ACCESS_TOKEN: secretToken,
    })
  );

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const { cookie, accountId } = await loginAndGetSeededIgAccount(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ accountId, imageUrl: 'https://example.com/bad.jpg', caption: 'Hi' }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 502);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'MEDIA_CREATE_FAILED');
    assert.equal(json.error.failedStage, 'create_container');
    assert.equal(calls.length, 1);
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.logs.length, 1);
    assert.equal(json.logs[0].outcome, 'error');
  } finally {
    await srv.close();
  }
});

test('V1 regression: Stage 2 partial failure reports MEDIA_PUBLISH_FAILED and preserves both stage logs', async () => {
  const secretToken = 'SECRET_TEST_TOKEN_STAGE2_ERR';
  const fetchImpl = async (url) => {
    if (url.endsWith('/media')) {
      return new Response(JSON.stringify({ id: 'creation_222' }), { status: 200 });
    }
    if (url.includes('/creation_222?fields=status_code')) {
      return new Response(JSON.stringify({ id: 'creation_222', status_code: 'FINISHED' }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: { message: 'Publish rejected' } }), { status: 500 });
  };

  const config = loadConfig(
    makeTestEnv({
      IG_USER_ID: '17841400001',
      META_ACCESS_TOKEN: secretToken,
    })
  );

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const { cookie, accountId } = await loginAndGetSeededIgAccount(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ accountId, imageUrl: 'https://example.com/pic.jpg', caption: '' }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 502);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'MEDIA_PUBLISH_FAILED');
    assert.equal(json.error.failedStage, 'publish_container');
    assert.match(json.error.message, /creation_222/);
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.logs.length, 3);
    assert.equal(json.logs[0].outcome, 'success');
    assert.equal(json.logs[1].outcome, 'success');
    assert.equal(json.logs[2].outcome, 'error');
  } finally {
    await srv.close();
  }
});

test('V1 regression: mock mode enforces validation (400) and returns isMock=true simulated IDs without external calls', async () => {
  let externalCalled = false;
  const fetchImpl = async () => {
    externalCalled = true;
    return new Response('{}', { status: 200 });
  };

  const config = loadConfig(makeTestEnv({ PUBLISH_MODE: 'mock' }));
  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const loginRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
    });
    const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] || '';

    const connRes = await fetch(`${srv.baseUrl}/api/oauth/mock/connect`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ platform: 'instagram' }),
    });
    const { data: connData } = await connRes.json();

    const invalidRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        accountId: connData.account.id,
        imageUrl: 'ftp://invalid.example.com/a.jpg',
        caption: 'Bad',
      }),
    });
    const invalidJson = await invalidRes.json();
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidJson.error.code, 'VALIDATION_ERROR');
    assert.equal(externalCalled, false);

    const validRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        accountId: connData.account.id,
        imageUrl: 'https://example.com/pic.jpg',
        caption: 'Mock post',
      }),
    });
    const validJson = await validRes.json();
    assert.equal(validRes.status, 200);
    assert.equal(validJson.success, true);
    assert.equal(validJson.data.result.mode, 'mock');
    assert.equal(validJson.data.result.isMock, true);
    assert.equal(validJson.data.result.published, true);
    assert.match(validJson.data.result.creationId, /^mock_ig_creation_/);
    assert.match(validJson.data.result.publishedMediaId, /^mock_ig_media_/);
    assert.equal(validJson.logs.length, 2);
    assert.equal(validJson.logs[0].mode, 'mock');
    assert.equal(externalCalled, false);
  } finally {
    await srv.close();
  }
});
