import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import {
  DEFAULT_META_OAUTH_SCOPES,
  REQUIRED_META_OAUTH_SCOPES,
  hasMetaOAuthConfig,
  loadConfig,
  validateRequiredMetaScopes,
} from '../src/config/env.js';

function makeLiveOAuthEnv(overrides = {}) {
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  return {
    PUBLISH_MODE: 'live',
    META_OAUTH_ENABLED: 'true',
    DATABASE_PATH: ':memory:',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    META_API_BASE_URL: 'https://graph.facebook.com/v27.0',
    META_APP_ID: 'meta_app_999',
    META_APP_SECRET: 'META_SECRET_DO_NOT_LOG_999',
    META_REDIRECT_URI: 'http://localhost:5000/api/oauth/meta/callback',
    ...overrides,
  };
}

function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function loginCookie(baseUrl) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
  });
  return res.headers.get('set-cookie')?.split(';')[0] || '';
}

test('Meta OAuth defaults derive official v27.0 URLs and the 5 required permissions (excluding pages_read_user_content)', () => {
  const config = loadConfig(makeLiveOAuthEnv());
  assert.equal(hasMetaOAuthConfig(config), true);
  assert.equal(config.metaOauthAuthorizeUrl, 'https://www.facebook.com/v27.0/dialog/oauth');
  assert.equal(config.metaTokenExchangeUrl, 'https://graph.facebook.com/v27.0/oauth/access_token');
  assert.equal(config.metaOauthScopes, DEFAULT_META_OAUTH_SCOPES);
  assert.equal(REQUIRED_META_OAUTH_SCOPES.includes('pages_read_user_content'), false);

  const checkAll = validateRequiredMetaScopes(config.metaOauthScopes);
  assert.equal(checkAll.valid, true);
  assert.deepEqual(checkAll.missing, []);
  for (const perm of [
    'pages_show_list',
    'pages_read_engagement',
    'pages_manage_posts',
    'instagram_basic',
    'instagram_content_publish',
  ]) {
    assert.equal(REQUIRED_META_OAUTH_SCOPES.includes(perm), true);
  }
});

test('Meta OAuth executes GET code exchange, fb_exchange_token long-lived swap, /me/permissions, and paginated /me/accounts discovery', async () => {
  const shortToken = 'SHORT_USER_TOK_111';
  const longToken = 'LONG_USER_TOK_60DAY_222';
  const pageToken1 = 'PAGE_TOKEN_ONE_333';
  const pageToken2 = 'PAGE_TOKEN_TWO_444';
  const capturedCalls = [];

  const fetchImpl = async (url, init = {}) => {
    capturedCalls.push({ url, method: init.method || 'GET', headers: init.headers || {} });
    const parsed = new URL(url);

    if (parsed.pathname === '/v27.0/oauth/access_token') {
      assert.equal(init.method, 'GET');
      if (parsed.searchParams.get('grant_type') === 'fb_exchange_token') {
        assert.equal(parsed.searchParams.get('fb_exchange_token'), shortToken);
        assert.equal(parsed.searchParams.get('client_secret'), 'META_SECRET_DO_NOT_LOG_999');
        return new Response(
          JSON.stringify({ access_token: longToken, token_type: 'bearer', expires_in: 5184000 }),
          { status: 200 }
        );
      }

      assert.equal(parsed.searchParams.get('code'), 'AUTH_CODE_SECRET_777');
      assert.equal(parsed.searchParams.get('redirect_uri'), 'http://localhost:5000/api/oauth/meta/callback');
      return new Response(
        JSON.stringify({ access_token: shortToken, token_type: 'bearer', expires_in: 3600 }),
        { status: 200 }
      );
    }

    if (parsed.pathname === '/v27.0/me/permissions') {
      assert.equal(init.headers.Authorization, `Bearer ${longToken}`);
      return new Response(
        JSON.stringify({
          data: REQUIRED_META_OAUTH_SCOPES.map((permission) => ({ permission, status: 'granted' })),
        }),
        { status: 200 }
      );
    }

    if (parsed.pathname === '/v27.0/me/accounts' && !parsed.searchParams.get('after')) {
      const fields = parsed.searchParams.get('fields') || '';
      assert.equal(fields.includes('account_type'), false);
      assert.equal(fields.includes('instagram_business_account{id,username,name}'), true);
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'page_1',
              name: 'Studio Flagship Page',
              access_token: pageToken1,
              instagram_business_account: {
                id: 'ig_biz_1',
                username: 'studio_flagship',
                name: 'Studio Flagship IG',
              },
            },
          ],
          paging: {
            next: 'https://graph.facebook.com/v27.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name}&limit=100&after=cursor_2',
          },
        }),
        { status: 200 }
      );
    }

    if (parsed.pathname === '/v27.0/me/accounts' && parsed.searchParams.get('after') === 'cursor_2') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'page_2',
              name: 'Studio Secondary Page',
              access_token: pageToken2,
            },
          ],
        }),
        { status: 200 }
      );
    }

    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(makeLiveOAuthEnv());
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    const authUrl = new URL(startRes.headers.get('location'));
    assert.equal(`${authUrl.origin}${authUrl.pathname}`, 'https://www.facebook.com/v27.0/dialog/oauth');
    assert.equal(authUrl.searchParams.get('client_id'), 'meta_app_999');
    assert.equal(authUrl.searchParams.get('response_type'), 'code');
    assert.equal(authUrl.searchParams.get('scope'), DEFAULT_META_OAUTH_SCOPES);

    const state = authUrl.searchParams.get('state');
    const cbRes = await fetch(
      `${srv.baseUrl}/api/oauth/meta/callback?code=AUTH_CODE_SECRET_777&state=${state}`,
      { headers: { Cookie: cookie }, redirect: 'manual' }
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=connected&count=3/);

    const listRes = await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } });
    const listText = await listRes.text();
    const listJson = JSON.parse(listText);
    assert.equal(listJson.data.accounts.length, 3);

    // Page tokens derived from long-lived user token are non-expiring; granted scopes match /me/permissions
    for (const acc of listJson.data.accounts) {
      assert.equal(acc.tokenExpiresAt, null);
      assert.deepEqual(acc.grantedScopes, REQUIRED_META_OAUTH_SCOPES);
    }

    // Ensure zero secrets leaked in API responses or operation logs
    const logsRes = await fetch(`${srv.baseUrl}/api/logs`, { headers: { Cookie: cookie } });
    const logsText = await logsRes.text();
    for (const secret of [
      'META_SECRET_DO_NOT_LOG_999',
      'AUTH_CODE_SECRET_777',
      shortToken,
      longToken,
      pageToken1,
      pageToken2,
    ]) {
      assert.equal(listText.includes(secret), false);
      assert.equal(logsText.includes(secret), false);
    }
  } finally {
    await srv.close();
  }
});

test('Meta OAuth persists accurate expiration when short-lived fallback occurs and enforces local expiry', async () => {
  const shortToken = 'SHORT_ONLY_TOKEN_555';
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v27.0/oauth/access_token') {
      if (parsed.searchParams.get('grant_type') === 'fb_exchange_token') {
        return new Response(
          JSON.stringify({ error: { message: 'Unsupported exchange grant' } }),
          { status: 400 }
        );
      }
      return new Response(
        JSON.stringify({ access_token: shortToken, token_type: 'bearer', expires_in: 3600 }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/accounts') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'page_short_1',
              name: 'Short-Lived Page',
              access_token: 'PAGE_SHORT_555',
              instagram_business_account: { id: 'ig_short_1', username: 'short_ig', name: 'Short IG' },
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(makeLiveOAuthEnv());
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');
    const cbRes = await fetch(`${srv.baseUrl}/api/oauth/meta/callback?code=CODE_SHORT&state=${state}`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=connected&count=2/);

    const listJson = await (await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } })).json();
    assert.equal(listJson.data.accounts.length, 2);
    for (const acc of listJson.data.accounts) {
      assert.ok(acc.tokenExpiresAt);
      const msRemaining = Date.parse(acc.tokenExpiresAt) - Date.now();
      assert.equal(msRemaining > 3000 * 1000 && msRemaining <= 3700 * 1000, true);
    }

    // Expire credentials in DB and verify /api/accounts and /api/posts/publish block cleanly
    const expiredIso = new Date(Date.now() - 60_000).toISOString();
    app.locals.db.prepare('UPDATE encrypted_credentials SET token_expires_at = ?').run(expiredIso);

    const syncedList = await (await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } })).json();
    assert.equal(syncedList.data.accounts[0].status, 'expired');

    const publishRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: syncedList.data.accounts[0].id,
        imageUrl: 'https://example.com/photo.jpg',
        caption: 'Should fail',
      }),
    });
    assert.equal(publishRes.status, 400); // ACCOUNT_NOT_ACTIVE because account was already synced to expired
  } finally {
    await srv.close();
  }
});

test('Meta OAuth handles token exchange errors safely without exposing secret query params', async () => {
  const fetchImpl = async (url) => {
    if (url.includes('/oauth/access_token')) {
      return new Response(
        JSON.stringify({
          error: {
            message: 'Invalid verification code format. Echo secret META_SECRET_DO_NOT_LOG_999',
            code: 100,
          },
        }),
        { status: 400 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(makeLiveOAuthEnv());
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');

    const cbRes = await fetch(`${srv.baseUrl}/api/oauth/meta/callback?code=BAD_CODE_123&state=${state}`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    const redirectLocation = cbRes.headers.get('location');
    assert.match(redirectLocation, /oauth=error&code=OAUTH_TOKEN_EXCHANGE_FAILED/);
    assert.equal(redirectLocation.includes('META_SECRET_DO_NOT_LOG_999'), false);

    const logsText = await (await fetch(`${srv.baseUrl}/api/logs`, { headers: { Cookie: cookie } })).text();
    assert.equal(logsText.includes('META_SECRET_DO_NOT_LOG_999'), false);
    assert.equal(logsText.includes('BAD_CODE_123'), false);
  } finally {
    await srv.close();
  }
});

test('Meta OAuth rejects /api/oauth/meta/start and callback when META_OAUTH_ENABLED=false even if PUBLISH_MODE=live', async () => {
  const config = loadConfig(makeLiveOAuthEnv({ PUBLISH_MODE: 'live', META_OAUTH_ENABLED: 'false' }));
  const app = createApp({ config });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, { headers: { Cookie: cookie } });
    const startJson = await startRes.json();
    assert.equal(startRes.status, 400);
    assert.equal(startJson.error.code, 'META_OAUTH_DISABLED');

    const cbRes = await fetch(`${srv.baseUrl}/api/oauth/meta/callback?code=c1&state=s1`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=error&code=META_OAUTH_DISABLED/);
  } finally {
    await srv.close();
  }
});

test('Real Meta OAuth works when META_OAUTH_ENABLED=true & PUBLISH_MODE=mock while real publishing stays disabled', async () => {
  const userShortTok = 'REAL_SHORT_TOK_MOCK_PUB';
  const userLongTok = 'REAL_LONG_TOK_MOCK_PUB';
  const realPageToken = 'REAL_PAGE_TOKEN_MOCK_PUB';
  const publishEndpointsCalled = [];

  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v27.0/oauth/access_token') {
      assert.equal(init.method, 'GET');
      if (parsed.searchParams.get('grant_type') === 'fb_exchange_token') {
        return new Response(
          JSON.stringify({ access_token: userLongTok, token_type: 'bearer', expires_in: 5184000 }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({ access_token: userShortTok, token_type: 'bearer', expires_in: 3600 }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/permissions') {
      return new Response(
        JSON.stringify({
          data: REQUIRED_META_OAUTH_SCOPES.map((permission) => ({ permission, status: 'granted' })),
        }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/accounts') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'real_page_500',
              name: 'Real Connected Page',
              access_token: realPageToken,
              instagram_business_account: {
                id: 'real_ig_600',
                username: 'real_brand_ig',
                name: 'Real Brand IG',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }

    // Track any unexpected real publishing endpoint hits
    if (
      parsed.pathname.endsWith('/media') ||
      parsed.pathname.endsWith('/media_publish') ||
      parsed.pathname.endsWith('/feed') ||
      parsed.pathname.endsWith('/photos')
    ) {
      publishEndpointsCalled.push(parsed.pathname);
    }

    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(makeLiveOAuthEnv({ PUBLISH_MODE: 'mock', META_OAUTH_ENABLED: 'true' }));
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);

    // Verify session exposes mode='mock' AND metaOauthEnabled=true cleanly
    const sessionJson = await (await fetch(`${srv.baseUrl}/api/auth/session`, { headers: { Cookie: cookie } })).json();
    assert.equal(sessionJson.data.mode, 'mock');
    assert.equal(sessionJson.data.metaOauthEnabled, true);

    // Complete real Meta OAuth connection in Mock Mode
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(startRes.status, 302);
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');

    const cbRes = await fetch(
      `${srv.baseUrl}/api/oauth/meta/callback?code=REAL_OAUTH_CODE_999&state=${state}`,
      { headers: { Cookie: cookie }, redirect: 'manual' }
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=connected&count=2/);

    // Verify both real (isMock=false) accounts were saved with encrypted tokens in SQLite
    const listText = await (await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } })).text();
    const listJson = JSON.parse(listText);
    assert.equal(listJson.data.accounts.length, 2);
    const fbAcc = listJson.data.accounts.find((a) => a.platform === 'facebook_page');
    const igAcc = listJson.data.accounts.find((a) => a.platform === 'instagram');
    assert.equal(fbAcc.isMock, false);
    assert.equal(igAcc.isMock, false);
    assert.equal(listText.includes(realPageToken), false);
    assert.equal(listText.includes(userLongTok), false);

    // Mock Connect simulator also remains functional in Mock Mode
    const mockRes = await fetch(`${srv.baseUrl}/api/oauth/mock/connect`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ platform: 'instagram', displayName: 'Preserved Mock IG' }),
    });
    assert.equal(mockRes.status, 201);

    // Attempting to publish to those real OAuth accounts while PUBLISH_MODE=mock must simulate only, making 0 real Graph API publish calls
    const igPubRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://example.com/safe-mock.jpg',
        caption: 'Safe mock publish on real IG account',
      }),
    });
    const igPubJson = await igPubRes.json();
    assert.equal(igPubRes.status, 200);
    assert.equal(igPubJson.data.result.mode, 'mock');
    assert.equal(igPubJson.data.result.isMock, true);
    assert.match(igPubJson.data.result.publishedMediaId, /^mock_ig_media_/);

    const fbPubRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: fbAcc.id,
        caption: 'Safe mock text publish on real FB page',
      }),
    });
    const fbPubJson = await fbPubRes.json();
    assert.equal(fbPubRes.status, 200);
    assert.equal(fbPubJson.data.result.mode, 'mock');
    assert.equal(fbPubJson.data.result.isMock, true);
    assert.match(fbPubJson.data.result.publishedMediaId, /^mock_fb_post_/);

    // Confirm ZERO live Meta Graph publishing requests were issued
    assert.deepEqual(publishEndpointsCalled, []);
  } finally {
    await srv.close();
  }
});

test('Meta OAuth ignores missing optional permissions but rejects missing genuinely required permissions', async () => {
  let declineRequired = false;
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v27.0/oauth/access_token') {
      return new Response(
        JSON.stringify({ access_token: 'USR_TOK_PERM_TEST', expires_in: 5184000 }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/permissions') {
      const permissions = [
        { permission: 'pages_show_list', status: 'granted' },
        { permission: 'pages_read_engagement', status: 'granted' },
        { permission: 'pages_manage_posts', status: 'granted' },
        { permission: 'instagram_basic', status: 'granted' },
        {
          permission: 'instagram_content_publish',
          status: declineRequired ? 'declined' : 'granted',
        },
        // Optional unrequired permission declined by user
        { permission: 'pages_read_user_content', status: 'declined' },
      ];
      return new Response(JSON.stringify({ data: permissions }), { status: 200 });
    }
    if (parsed.pathname === '/v27.0/me/accounts') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'page_opt_1',
              name: 'Optional Perm Page',
              access_token: 'PAGE_OPT_TOK_1',
            },
          ],
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(
    makeLiveOAuthEnv({
      META_OAUTH_SCOPES: `${DEFAULT_META_OAUTH_SCOPES},pages_read_user_content`,
    })
  );
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);

    // 1. Declined optional permission (pages_read_user_content) does NOT block connection
    const s1 = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const state1 = new URL(s1.headers.get('location')).searchParams.get('state');
    const cb1 = await fetch(`${srv.baseUrl}/api/oauth/meta/callback?code=CODE_OPT&state=${state1}`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(cb1.status, 302);
    assert.match(cb1.headers.get('location'), /oauth=connected&count=1/);

    // 2. Declined required permission (instagram_content_publish) blocks with clear actionable error
    declineRequired = true;
    const s2 = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const state2 = new URL(s2.headers.get('location')).searchParams.get('state');
    const cb2 = await fetch(`${srv.baseUrl}/api/oauth/meta/callback?code=CODE_REQ&state=${state2}`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(cb2.status, 302);
    const errLoc = new URL(cb2.headers.get('location'));
    assert.equal(errLoc.searchParams.get('oauth'), 'error');
    assert.equal(errLoc.searchParams.get('code'), 'OAUTH_MISSING_PERMISSIONS');
    assert.match(errLoc.searchParams.get('message'), /instagram_content_publish/);
  } finally {
    await srv.close();
  }
});

test('Invalidated Meta token triggers reconnection (status=expired) even when stored expiry has not passed', async () => {
  const fetchImpl = async () =>
    new Response(
      JSON.stringify({
        error: {
          message: 'Error validating access token: The session has been invalidated because the user changed their password.',
          type: 'OAuthException',
          code: 190,
          error_subcode: 460,
        },
      }),
      { status: 400 }
    );

  const config = loadConfig(makeLiveOAuthEnv());
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const { createCryptoService } = await import('../src/services/cryptoService.js');
    const { createAccountRepo } = await import('../src/db/accountRepo.js');
    const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
    const repo = createAccountRepo(app.locals.db);

    const futureIso = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();

    const fbPage = repo.upsertAccountWithCredential({
      platform: 'facebook_page',
      externalAccountId: 'page_revoked_1',
      accountType: 'page',
      displayName: 'Revoked Future Page',
      status: 'active',
      credential: {
        ...crypto.encryptToken('REVOKED_FUTURE_PAGE_TOKEN'),
        tokenKind: 'facebook_page_token',
        tokenExpiresAt: futureIso,
      },
    });

    const igBiz = repo.upsertAccountWithCredential({
      platform: 'instagram',
      externalAccountId: 'ig_revoked_1',
      accountType: 'business',
      displayName: 'Revoked Non-Expiring IG',
      status: 'active',
      credential: {
        ...crypto.encryptToken('REVOKED_NONEXPIRING_IG_TOKEN'),
        tokenKind: 'instagram_token',
        tokenExpiresAt: null,
      },
    });

    // 1. Verify endpoint detects HTTP 400 subcode 460 despite future tokenExpiresAt and triggers reconnect state
    const verifyRes = await fetch(`${srv.baseUrl}/api/accounts/${fbPage.id}/verify`, {
      headers: { Cookie: cookie },
    });
    const verifyJson = await verifyRes.json();
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyJson.data.account.status, 'expired');
    assert.match(verifyJson.data.account.lastError, /Reconnect the account/i);

    // 2. Direct publish on invalidated IG token (tokenExpiresAt = null) transitions status to expired immediately
    const pubRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igBiz.id,
        imageUrl: 'https://example.com/photo.jpg',
        caption: 'Should mark expired',
      }),
    });
    const pubJson = await pubRes.json();
    assert.equal(pubRes.status, 401);
    assert.equal(pubJson.error.code, 'TOKEN_EXPIRED');
    assert.match(pubJson.error.message, /Reconnect/i);

    const accountsAfter = await (await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } })).json();
    assert.equal(accountsAfter.data.accounts.every((a) => a.status === 'expired'), true);
  } finally {
    await srv.close();
  }
});

test('Meta OAuth records safe diagnostic logs for /me/permissions and 0-account /me/accounts without leaking secrets', async () => {
  const userSecretTok = 'EMPTY_DIAG_USER_TOK_999';
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v27.0/oauth/access_token') {
      return new Response(
        JSON.stringify({ access_token: userSecretTok, token_type: 'bearer', expires_in: 5184000 }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/permissions') {
      return new Response(
        JSON.stringify({
          data: [
            ...REQUIRED_META_OAUTH_SCOPES.map((permission) => ({ permission, status: 'granted' })),
            { permission: 'business_management', status: 'declined' },
          ],
        }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/accounts') {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (parsed.pathname === '/v27.0/me/businesses') {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(makeLiveOAuthEnv({ PUBLISH_MODE: 'mock', META_OAUTH_ENABLED: 'true' }));
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start?rerequest=true`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const authUrl = new URL(startRes.headers.get('location'));
    assert.equal(authUrl.searchParams.get('auth_type'), 'rerequest');

    const cbRes = await fetch(
      `${srv.baseUrl}/api/oauth/meta/callback?code=DIAG_CODE_777&state=${authUrl.searchParams.get('state')}`,
      { headers: { Cookie: cookie }, redirect: 'manual' }
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=connected&count=0/);

    const logsJson = await (await fetch(`${srv.baseUrl}/api/logs`, { headers: { Cookie: cookie } })).json();
    const logsText = JSON.stringify(logsJson);
    assert.equal(logsText.includes(userSecretTok), false);
    assert.equal(logsText.includes('DIAG_CODE_777'), false);
    assert.equal(logsText.includes('META_SECRET_DO_NOT_LOG_999'), false);

    const permLog = logsJson.data.logs.find((l) => l.operation === 'Verify Granted Permissions');
    assert.equal(permLog.httpStatus, 200);
    assert.match(permLog.message, /business_management:declined/);

    const accLog = logsJson.data.logs.find((l) => l.operation === 'Discover Authorized Accounts');
    assert.equal(accLog.httpStatus, 200);
    assert.match(accLog.message, /0 Page\(s\).*0 linked Instagram account\(s\)/);

    const bizLog = logsJson.data.logs.find((l) => l.operation === 'Discover Business Portfolios');
    assert.equal(bizLog.httpStatus, 200);
    assert.match(bizLog.message, /0 Business Portfolio\(s\)/);
  } finally {
    await srv.close();
  }
});

test('Meta OAuth falls back to Business Portfolio owned_pages and connected_instagram_account when /me/accounts is empty', async () => {
  const userTok = 'BIZ_USER_TOK_111';
  const bizPageTok = 'BIZ_PAGE_TOK_222';

  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v27.0/oauth/access_token') {
      return new Response(
        JSON.stringify({ access_token: userTok, token_type: 'bearer', expires_in: 5184000 }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/permissions') {
      return new Response(
        JSON.stringify({
          data: [
            ...REQUIRED_META_OAUTH_SCOPES,
            'business_management',
          ].map((permission) => ({ permission, status: 'granted' })),
        }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/me/accounts') {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (parsed.pathname === '/v27.0/me/businesses') {
      return new Response(
        JSON.stringify({ data: [{ id: 'biz_900', name: 'Ads4Ai Portfolio' }] }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/biz_900/owned_pages') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'page_ads4ai',
              name: 'Ads4Ai',
              access_token: bizPageTok,
              connected_instagram_account: {
                id: 'ig_adswithai',
                username: 'adswithai',
                name: 'Ads With AI',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }
    if (parsed.pathname === '/v27.0/biz_900/client_pages') {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = loadConfig(makeLiveOAuthEnv({ PUBLISH_MODE: 'mock', META_OAUTH_ENABLED: 'true' }));
  const app = createApp({ config, fetchImpl });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const startRes = await fetch(`${srv.baseUrl}/api/oauth/meta/start`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    const state = new URL(startRes.headers.get('location')).searchParams.get('state');

    const cbRes = await fetch(`${srv.baseUrl}/api/oauth/meta/callback?code=BIZ_CODE&state=${state}`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    });
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.headers.get('location'), /oauth=connected&count=2/);

    const accountsRes = await (await fetch(`${srv.baseUrl}/api/accounts`, { headers: { Cookie: cookie } })).json();
    assert.equal(accountsRes.data.accounts.length, 2);
    assert.equal(
      accountsRes.data.accounts.some((a) => a.platform === 'facebook_page' && a.displayName === 'Ads4Ai'),
      true
    );
    assert.equal(
      accountsRes.data.accounts.some((a) => a.platform === 'instagram' && a.username === 'adswithai'),
      true
    );
  } finally {
    await srv.close();
  }
});
