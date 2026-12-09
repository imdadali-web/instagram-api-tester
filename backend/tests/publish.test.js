import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

function startTestServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

test('live two-stage publishing calls /media then /media_publish and returns publishedMediaId without leaking token', async () => {
  const secretToken = 'SECRET_TEST_TOKEN_DO_NOT_LEAK_12345';
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body, auth: init.headers.Authorization });
    if (url.endsWith('/media')) {
      return new Response(JSON.stringify({ id: 'creation_111' }), { status: 200 });
    }
    if (url.endsWith('/media_publish')) {
      return new Response(JSON.stringify({ id: 'media_999' }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: { message: 'Unexpected URL' } }), { status: 404 });
  };

  const config = loadConfig({
    PUBLISH_MODE: 'live',
    META_API_BASE_URL: 'https://graph.facebook.com/v27.0',
    IG_USER_ID: '17841400001',
    META_ACCESS_TOKEN: secretToken,
  });

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: 'https://example.com/pic.jpg', caption: 'Hello IG' }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 200);
    assert.equal(json.success, true);
    assert.equal(json.data.mode, 'live');
    assert.equal(json.data.isMock, false);
    assert.equal(json.data.published, true);
    assert.equal(json.data.creationId, 'creation_111');
    assert.equal(json.data.publishedMediaId, 'media_999');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://graph.facebook.com/v27.0/17841400001/media');
    assert.equal(calls[1].url, 'https://graph.facebook.com/v27.0/17841400001/media_publish');
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.logs.length, 2);
    assert.equal(json.logs[0].operation, 'Create Media Container');
    assert.equal(json.logs[1].operation, 'Publish Media Container');
  } finally {
    await srv.close();
  }
});

test('Stage 1 failure aborts Stage 2 and redacts any secret echoed in error', async () => {
  const secretToken = 'SECRET_TEST_TOKEN_STAGE1_ERR';
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return new Response(
      JSON.stringify({ error: { message: `Invalid image URL for token ${secretToken}` } }),
      { status: 400 }
    );
  };

  const config = loadConfig({
    PUBLISH_MODE: 'live',
    IG_USER_ID: '17841400001',
    META_ACCESS_TOKEN: secretToken,
  });

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: 'https://example.com/bad.jpg', caption: 'Hi' }),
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

test('Stage 2 partial failure reports MEDIA_PUBLISH_FAILED and preserves both stage logs', async () => {
  const secretToken = 'SECRET_TEST_TOKEN_STAGE2_ERR';
  const fetchImpl = async (url) => {
    if (url.endsWith('/media')) {
      return new Response(JSON.stringify({ id: 'creation_222' }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: { message: 'Publish rejected' } }), { status: 500 });
  };

  const config = loadConfig({
    PUBLISH_MODE: 'live',
    IG_USER_ID: '17841400001',
    META_ACCESS_TOKEN: secretToken,
  });

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: 'https://example.com/pic.jpg', caption: '' }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 502);
    assert.equal(json.success, false);
    assert.equal(json.error.code, 'MEDIA_PUBLISH_FAILED');
    assert.equal(json.error.failedStage, 'publish_container');
    assert.match(json.error.message, /creation_222/);
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.logs.length, 2);
    assert.equal(json.logs[0].outcome, 'success');
    assert.equal(json.logs[1].outcome, 'error');
  } finally {
    await srv.close();
  }
});

test('Missing live credentials returns 500 CONFIG_ERROR before contacting Meta', async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };

  const config = loadConfig({
    PUBLISH_MODE: 'live',
    IG_USER_ID: '',
    META_ACCESS_TOKEN: '',
  });

  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: 'https://example.com/pic.jpg', caption: 'Hi' }),
    });
    const json = await res.json();

    assert.equal(res.status, 500);
    assert.equal(json.error.code, 'CONFIG_ERROR');
    assert.equal(json.error.failedStage, 'config');
    assert.equal(called, false);
  } finally {
    await srv.close();
  }
});

test('mock mode enforces validation (400) and returns isMock=true simulated IDs without external calls', async () => {
  let externalCalled = false;
  const fetchImpl = async () => {
    externalCalled = true;
    return new Response('{}', { status: 200 });
  };

  const config = loadConfig({ PUBLISH_MODE: 'mock' });
  const srv = await startTestServer(createApp({ config, fetchImpl }));
  try {
    const invalidRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: 'ftp://invalid.example.com/a.jpg', caption: 'Bad' }),
    });
    const invalidJson = await invalidRes.json();
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidJson.error.code, 'VALIDATION_ERROR');
    assert.equal(externalCalled, false);

    const validRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageUrl: 'https://example.com/pic.jpg', caption: 'Mock post' }),
    });
    const validJson = await validRes.json();
    assert.equal(validRes.status, 200);
    assert.equal(validJson.success, true);
    assert.equal(validJson.data.mode, 'mock');
    assert.equal(validJson.data.isMock, true);
    assert.equal(validJson.data.published, true);
    assert.match(validJson.data.creationId, /^mock_creation_/);
    assert.match(validJson.data.publishedMediaId, /^mock_media_/);
    assert.equal(validJson.logs.length, 2);
    assert.equal(validJson.logs[0].mode, 'mock');
    assert.equal(externalCalled, false);
  } finally {
    await srv.close();
  }
});

test('GET /api/account returns mock account in mock mode and GET/DELETE /api/logs manage transient logs', async () => {
  const config = loadConfig({ PUBLISH_MODE: 'mock' });
  const srv = await startTestServer(createApp({ config }));
  try {
    const accRes = await fetch(`${srv.baseUrl}/api/account`);
    const accJson = await accRes.json();
    assert.equal(accRes.status, 200);
    assert.equal(accJson.success, true);
    assert.equal(accJson.data.mode, 'mock');
    assert.equal(accJson.data.ready, true);
    assert.equal(accJson.data.account.username, 'mock_demo_account');

    const logsRes = await fetch(`${srv.baseUrl}/api/logs`);
    const logsJson = await logsRes.json();
    assert.equal(logsRes.status, 200);
    assert.equal(logsJson.data.logs.length, 1);

    const delRes = await fetch(`${srv.baseUrl}/api/logs`, { method: 'DELETE' });
    const delJson = await delRes.json();
    assert.equal(delRes.status, 200);
    assert.equal(delJson.data.cleared, true);

    const afterRes = await fetch(`${srv.baseUrl}/api/logs`);
    const afterJson = await afterRes.json();
    assert.equal(afterJson.data.logs.length, 0);
  } finally {
    await srv.close();
  }
});

test('GET /api/account fetches live username without exposing token and handles lookup errors cleanly', async () => {
  const secretToken = 'SECRET_LIVE_ACCOUNT_TOKEN_999';
  const fetchSuccess = async (url, init) => {
    assert.equal(url, 'https://graph.facebook.com/v27.0/17841400001?fields=id,username');
    assert.equal(init.headers.Authorization, `Bearer ${secretToken}`);
    return new Response(JSON.stringify({ id: '17841400001', username: 'brand_official' }), {
      status: 200,
    });
  };

  const config = loadConfig({
    PUBLISH_MODE: 'live',
    IG_USER_ID: '17841400001',
    META_ACCESS_TOKEN: secretToken,
  });

  const srvOk = await startTestServer(createApp({ config, fetchImpl: fetchSuccess }));
  try {
    const res = await fetch(`${srvOk.baseUrl}/api/account`);
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 200);
    assert.equal(json.data.ready, true);
    assert.equal(json.data.account.igUserId, '17841400001');
    assert.equal(json.data.account.username, 'brand_official');
    assert.equal(raw.includes(secretToken), false);
  } finally {
    await srvOk.close();
  }

  const fetchFail = async () =>
    new Response(JSON.stringify({ error: { message: `Bad token ${secretToken}` } }), { status: 401 });
  const srvErr = await startTestServer(createApp({ config, fetchImpl: fetchFail }));
  try {
    const res = await fetch(`${srvErr.baseUrl}/api/account`);
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 200);
    assert.equal(json.data.ready, false);
    assert.equal(json.data.account, null);
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.logs[0].outcome, 'error');
  } finally {
    await srvErr.close();
  }
});
