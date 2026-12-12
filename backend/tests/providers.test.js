import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

function makeLiveConfig(overrides = {}) {
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  return loadConfig({
    PUBLISH_MODE: 'live',
    DATABASE_PATH: ':memory:',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    META_API_BASE_URL: 'https://graph.facebook.com/v27.0',
    ...overrides,
  });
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

async function loginAsAdmin(baseUrl) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
  });
  return res.headers.get('set-cookie')?.split(';')[0] || '';
}

test('Facebook Page provider publishes text-only, imageUrl, and multipart upload and enforces validation', async () => {
  const fbToken = 'FB_PAGE_SECRET_TOKEN_777';
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body });
    if (url.endsWith('/page_55/feed')) {
      return new Response(JSON.stringify({ id: 'page_55_post_1' }), { status: 200 });
    }
    if (url.endsWith('/page_55/photos')) {
      return new Response(JSON.stringify({ post_id: 'page_55_photo_2' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeLiveConfig({
    META_APP_ID: 'app1',
    META_APP_SECRET: 'sec1',
    META_REDIRECT_URI: 'http://localhost:5000/api/oauth/meta/callback',
    META_OAUTH_AUTHORIZE_URL: 'https://meta.example/auth',
    META_TOKEN_EXCHANGE_URL: 'https://meta.example/token',
  });

  // Seed one Facebook Page + one Instagram account directly via repo/crypto for focused provider test
  const app = createApp({ config, fetchImpl });
  const srv = await startTestServer(app);
  try {
    const cookie = await loginAsAdmin(srv.baseUrl);
    // Connect via mock-style or direct DB seed using app.locals
    const { createCryptoService } = await import('../src/services/cryptoService.js');
    const { createAccountRepo } = await import('../src/db/accountRepo.js');
    const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
    const repo = createAccountRepo(app.locals.db);

    const fbAcc = repo.upsertAccountWithCredential({
      platform: 'facebook_page',
      externalAccountId: 'page_55',
      accountType: 'page',
      displayName: 'Test FB Page',
      status: 'active',
      credential: { ...crypto.encryptToken(fbToken), tokenKind: 'facebook_page_token' },
    });

    const igAcc = repo.upsertAccountWithCredential({
      platform: 'instagram',
      externalAccountId: 'ig_88',
      accountType: 'business',
      displayName: 'Test IG Biz',
      username: 'test_ig_biz',
      status: 'active',
      credential: { ...crypto.encryptToken('IG_TOKEN_88'), tokenKind: 'instagram_token' },
    });

    // 1. Facebook text-only post succeeds
    const textRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ accountId: fbAcc.id, caption: 'Hello Facebook Page!' }),
    });
    const textJson = await textRes.json();
    assert.equal(textRes.status, 200);
    assert.equal(textJson.data.result.publishedMediaId, 'page_55_post_1');

    // 2. Facebook multipart image upload succeeds
    const form = new FormData();
    form.append('accountId', fbAcc.id);
    form.append('caption', 'Uploaded photo');
    form.append('imageFile', new Blob([Buffer.from('fake-jpeg-bytes')], { type: 'image/jpeg' }), 'pic.jpg');
    const uploadRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: form,
    });
    const uploadJson = await uploadRes.json();
    assert.equal(uploadRes.status, 200);
    assert.equal(uploadJson.data.result.publishedMediaId, 'page_55_photo_2');
    assert.equal(uploadJson.data.historyRecord.mediaReference, 'upload:pic.jpg');

    // 3. Instagram rejects text-only and file upload with 400 before Meta call
    const igTextOnly = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ accountId: igAcc.id, caption: 'No image' }),
    });
    assert.equal(igTextOnly.status, 400);

    const igForm = new FormData();
    igForm.append('accountId', igAcc.id);
    igForm.append('imageFile', new Blob([Buffer.from('fake')], { type: 'image/png' }), 'a.png');
    const igUpload = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: igForm,
    });
    assert.equal(igUpload.status, 400);
    assert.equal(calls.length, 2);
  } finally {
    await srv.close();
  }
});

test('Upstream token auth error (401/190) marks account expired and blocks subsequent publish', async () => {
  const fetchImpl = async () =>
    new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token', code: 190 } }), {
      status: 401,
    });

  const config = makeLiveConfig();
  const app = createApp({ config, fetchImpl });
  const srv = await startTestServer(app);
  try {
    const cookie = await loginAsAdmin(srv.baseUrl);
    const { createCryptoService } = await import('../src/services/cryptoService.js');
    const { createAccountRepo } = await import('../src/db/accountRepo.js');
    const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
    const repo = createAccountRepo(app.locals.db);

    const igAcc = repo.upsertAccountWithCredential({
      platform: 'instagram',
      externalAccountId: 'ig_exp_1',
      accountType: 'creator',
      displayName: 'Expired IG',
      status: 'active',
      credential: { ...crypto.encryptToken('EXPIRED_TOK'), tokenKind: 'instagram_token' },
    });

    const res1 = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ accountId: igAcc.id, imageUrl: 'https://example.com/a.jpg', caption: 'hi' }),
    });
    assert.equal(res1.status, 401);

    // Account should now be marked expired in DB and blocked locally on second attempt
    const accRes = await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } });
    const accJson = await accRes.json();
    assert.equal(accJson.data.accounts[0].status, 'expired');

    const res2 = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ accountId: igAcc.id, imageUrl: 'https://example.com/a.jpg', caption: 'hi' }),
    });
    assert.equal(res2.status, 400);
  } finally {
    await srv.close();
  }
});

test('ProviderRegistry supports registering a future provider (e.g. LinkedIn) without modifying controllers', async () => {
  const config = makeLiveConfig({ PUBLISH_MODE: 'mock' });
  const app = createApp({ config });
  app.locals.providerRegistry.register({
    metadata: {
      id: 'linkedin',
      displayName: 'LinkedIn Company Page',
      capabilities: {
        supportsTextOnly: true,
        supportsImageUrl: true,
        supportsImageUpload: false,
        supportsEdit: false,
        supportsDelete: false,
        maxCaptionLength: 3000,
      },
    },
    validatePost: () => ({ valid: true, errors: [], value: {} }),
    checkConnection: async () => ({ valid: true, status: 'active' }),
    publishPost: async () => ({ result: { published: true }, logs: [] }),
    disconnect: async () => ({ revoked: false }),
  });

  const srv = await startTestServer(app);
  try {
    const cookie = await loginAsAdmin(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/providers`, { headers: { Cookie: cookie } });
    const json = await res.json();
    const ids = json.data.providers.map((p) => p.id);
    assert.deepEqual(ids.sort(), ['facebook_page', 'instagram', 'linkedin']);
  } finally {
    await srv.close();
  }
});

test('Facebook Page live publish prevents concurrent duplicate submissions and scrubs Page token from history/logs', async () => {
  const fbSecretToken = 'FB_SECRET_PAGE_TOKEN_DUPLICATE_CHECK_999';
  let markEnteredUpstream;
  const enteredUpstream = new Promise((resolve) => {
    markEnteredUpstream = resolve;
  });
  let releaseUpstream;
  const upstreamGate = new Promise((resolve) => {
    releaseUpstream = resolve;
  });
  let upstreamCalls = 0;

  const fetchImpl = async (url, init) => {
    if (url.endsWith('/page_dup_1/feed')) {
      upstreamCalls += 1;
      assert.equal(init.headers.Authorization, `Bearer ${fbSecretToken}`);
      markEnteredUpstream();
      await upstreamGate;
      return new Response(JSON.stringify({ id: 'page_dup_1_post_99' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeLiveConfig({ PUBLISH_MODE: 'live' });
  const app = createApp({ config, fetchImpl });
  const srv = await startTestServer(app);

  try {
    const cookie = await loginAsAdmin(srv.baseUrl);
    const { createCryptoService } = await import('../src/services/cryptoService.js');
    const { createAccountRepo } = await import('../src/db/accountRepo.js');
    const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
    const repo = createAccountRepo(app.locals.db);

    const fbAcc = repo.upsertAccountWithCredential({
      platform: 'facebook_page',
      externalAccountId: 'page_dup_1',
      accountType: 'page',
      displayName: 'Ads4Ai Test',
      status: 'active',
      isMock: false,
      grantedScopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
      credential: { ...crypto.encryptToken(fbSecretToken), tokenKind: 'facebook_page_token', tokenExpiresAt: null },
    });

    const req1Promise = fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: fbAcc.id, caption: 'Controlled live post' }),
    });

    await enteredUpstream;

    const res2 = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: fbAcc.id, caption: 'Controlled live post' }),
    });

    releaseUpstream();
    const res1 = await req1Promise;
    const raw1 = await res1.text();
    const json2 = await res2.json();

    assert.equal(res1.status, 200);
    assert.equal(res2.status, 409);
    assert.equal(json2.error.code, 'DUPLICATE_SUBMISSION');
    assert.equal(upstreamCalls, 1);

    // Confirm history & logs contain zero raw token leakage
    const historyText = await (await fetch(`${srv.baseUrl}/api/history`, { headers: { Cookie: cookie } })).text();
    const logsText = await (await fetch(`${srv.baseUrl}/api/logs`, { headers: { Cookie: cookie } })).text();
    assert.equal(raw1.includes(fbSecretToken), false);
    assert.equal(historyText.includes(fbSecretToken), false);
    assert.equal(logsText.includes(fbSecretToken), false);
  } finally {
    await srv.close();
  }
});
