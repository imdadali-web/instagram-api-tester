import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createCryptoService } from '../src/services/cryptoService.js';

function makeTestEnv(overrides = {}) {
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  return {
    PUBLISH_MODE: 'mock',
    DATABASE_PATH: ':memory:',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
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

async function loginAsAdmin(baseUrl, password = 'admin-pass-123') {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password }),
  });
  const cookie = res.headers.get('set-cookie')?.split(';')[0] || '';
  return { res, cookie };
}

test('AES-256-GCM cryptoService round-trips tokens and detects ciphertext tampering', () => {
  const crypto = createCryptoService({ encryptionKey: randomBytes(32).toString('hex') });
  const encrypted = crypto.encryptToken('EAAB_PAGE_TOKEN_XYZ');
  assert.notEqual(encrypted.ciphertext, 'EAAB_PAGE_TOKEN_XYZ');
  assert.equal(crypto.decryptToken(encrypted), 'EAAB_PAGE_TOKEN_XYZ');

  const tampered = { ...encrypted, authTag: randomBytes(16).toString('base64') };
  assert.throws(() => crypto.decryptToken(tampered), /could not be decrypted/i);
});

test('Admin auth protects workspace routes (401) and CSRF guard blocks missing header (403)', async () => {
  const config = loadConfig(makeTestEnv());
  const srv = await startTestServer(createApp({ config }));
  try {
    const unauth = await fetch(`${srv.baseUrl}/api/accounts`);
    assert.equal(unauth.status, 401);

    const noCsrf = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
    });
    assert.equal(noCsrf.status, 403);

    const badLogin = await loginAsAdmin(srv.baseUrl, 'wrong-pass');
    assert.equal(badLogin.res.status, 401);

    const goodLogin = await loginAsAdmin(srv.baseUrl);
    assert.equal(goodLogin.res.status, 200);
    assert.ok(goodLogin.cookie.includes('sm_admin_session='));

    const authed = await fetch(`${srv.baseUrl}/api/accounts`, {
      headers: { Cookie: goodLogin.cookie },
    });
    assert.equal(authed.status, 200);
  } finally {
    await srv.close();
  }
});

test('Meta OAuth validates single-use CSRF state, excludes personal IG, encrypts tokens, and soft-disconnects', async () => {
  const pageToken = 'PAGE_SECRET_TOKEN_ABC123';
  const userToken = 'USER_SECRET_TOKEN_XYZ987';
  const fetchImpl = async (url, init = {}) => {
    if (url.startsWith('https://meta.example/oauth/token')) {
      assert.equal(init.method, 'GET');
      return new Response(JSON.stringify({ access_token: userToken, expires_in: 5184000 }), {
        status: 200,
      });
    }
    if (url.includes('/me/accounts')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'page_101',
              name: 'Client Brand Page',
              access_token: pageToken,
              instagram_business_account: {
                id: 'ig_202',
                username: 'client_brand_ig',
                name: 'Client Brand IG',
                account_type: 'BUSINESS',
              },
            },
            {
              id: 'page_102',
              name: 'Personal Linked Page',
              access_token: pageToken,
              instagram_business_account: {
                id: 'ig_personal_999',
                username: 'personal_user',
                account_type: 'PERSONAL',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(
    makeTestEnv({
      PUBLISH_MODE: 'live',
      META_OAUTH_ENABLED: 'true',
      META_APP_ID: 'app_123',
      META_APP_SECRET: 'secret_456',
      META_REDIRECT_URI: 'http://localhost:5000/api/oauth/meta/callback',
      META_OAUTH_AUTHORIZE_URL: 'https://meta.example/dialog/oauth',
      META_TOKEN_EXCHANGE_URL: 'https://meta.example/oauth/token',
      META_OAUTH_SCOPES: 'pages_manage_posts,instagram_content_publish',
    })
  );

  const app = createApp({ config, fetchImpl });
  const srv = await startTestServer(app);
  try {
    const { cookie } = await loginAsAdmin(srv.baseUrl);

    // Mock connect must be blocked in live mode
    const mockDenied = await fetch(`${srv.baseUrl}/api/oauth/mock/connect`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ platform: 'instagram' }),
    });
    assert.equal(mockDenied.status, 403);

    // Start OAuth (manual redirect capture)
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    const location = new URL(startRes.headers.get('location'));
    const state = location.searchParams.get('state');
    assert.ok(state);

    // Callback with valid state
    const cbRes = await fetch(
      `${srv.baseUrl}/api/oauth/meta/callback?code=auth_code_1&state=${state}`,
      { headers: { Cookie: cookie }, redirect: 'manual' }
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=connected&count=3&skippedPersonal=1/);

    // Replay same state must be rejected
    const replayRes = await fetch(
      `${srv.baseUrl}/api/oauth/meta/callback?code=auth_code_1&state=${state}`,
      { headers: { Cookie: cookie }, redirect: 'manual' }
    );
    assert.equal(replayRes.status, 302);
    assert.match(replayRes.headers.get('location'), /oauth=error&code=OAUTH_STATE_INVALID/);

    // List connected accounts: 2 Pages + 1 Business IG (personal IG excluded), zero tokens exposed
    const listRes = await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } });
    const listRaw = await listRes.text();
    const listJson = JSON.parse(listRaw);
    assert.equal(listJson.data.accounts.length, 3);
    assert.equal(listRaw.includes(pageToken), false);
    assert.equal(listRaw.includes(userToken), false);

    // Verify ciphertext in SQLite is not plaintext
    const credRow = app.locals.db.prepare('SELECT ciphertext FROM encrypted_credentials LIMIT 1').get();
    assert.ok(credRow.ciphertext);
    assert.equal(credRow.ciphertext.includes(pageToken), false);

    // Disconnect IG account removes encrypted credential but retains row as disconnected
    const igAcc = listJson.data.accounts.find((a) => a.platform === 'instagram');
    const discRes = await fetch(`${srv.baseUrl}/api/accounts/${igAcc.id}/disconnect`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
    });
    const discJson = await discRes.json();
    assert.equal(discRes.status, 200);
    assert.equal(discJson.data.account.status, 'disconnected');

    const remainingCred = app.locals.db
      .prepare('SELECT * FROM encrypted_credentials WHERE account_id = ?')
      .get(igAcc.id);
    assert.equal(remainingCred, undefined);
  } finally {
    await srv.close();
  }
});
