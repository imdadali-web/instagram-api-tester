import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

function makeIgConfig(overrides = {}) {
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
    IG_CONTAINER_POLL_INTERVAL_MS: '5',
    IG_CONTAINER_POLL_TIMEOUT_MS: '80',
    ...overrides,
  });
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

async function loginAndSeedIg(app, config, token = 'IG_CONTAINER_SECRET_TOK_111') {
  const { createCryptoService } = await import('../src/services/cryptoService.js');
  const { createAccountRepo } = await import('../src/db/accountRepo.js');
  const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
  const repo = createAccountRepo(app.locals.db);

  const igAcc = repo.upsertAccountWithCredential({
    platform: 'instagram',
    externalAccountId: 'ig_proc_900',
    accountType: 'business',
    displayName: 'Ads IG',
    username: 'adswithai',
    status: 'active',
    isMock: false,
    credential: { ...crypto.encryptToken(token), tokenKind: 'instagram_token', tokenExpiresAt: null },
  });

  return igAcc;
}

async function loginCookie(baseUrl) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
  });
  return res.headers.get('set-cookie')?.split(';')[0] || '';
}

test('Instagram container polling waits for IN_PROGRESS -> FINISHED before calling /media_publish', async () => {
  const secretToken = 'IG_POLL_SECRET_OK_123';
  const calls = [];
  let statusChecks = 0;

  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method });
    if (url.endsWith('/ig_proc_900/media')) {
      return new Response(JSON.stringify({ id: 'creation_in_prog_1' }), { status: 200 });
    }
    if (url.includes('/creation_in_prog_1?fields=status_code')) {
      statusChecks += 1;
      const statusCode = statusChecks < 3 ? 'IN_PROGRESS' : 'FINISHED';
      return new Response(JSON.stringify({ id: 'creation_in_prog_1', status_code: statusCode }), {
        status: 200,
      });
    }
    if (url.endsWith('/ig_proc_900/media_publish')) {
      return new Response(JSON.stringify({ id: 'ig_published_in_prog_1' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeIgConfig();
  const app = createApp({ config, fetchImpl });
  const igAcc = await loginAndSeedIg(app, config, secretToken);
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        caption: 'Polled publish',
      }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 200);
    assert.equal(statusChecks, 3);
    assert.equal(calls.at(-1).url.endsWith('/ig_proc_900/media_publish'), true);
    assert.equal(json.data.result.publishedMediaId, 'ig_published_in_prog_1');
    assert.equal(json.data.historyRecord.creationId, 'creation_in_prog_1');
    assert.equal(json.logs.length, 3);
    assert.equal(json.logs[1].operation, 'Check Media Container Status');
    assert.match(json.logs[1].message, /FINISHED.*attempts: 3/);
    assert.equal(raw.includes(secretToken), false);
  } finally {
    await srv.close();
  }
});

test('Instagram container ERROR status aborts without calling /media_publish and sanitizes errors', async () => {
  const secretToken = 'IG_CONTAINER_ERROR_SECRET_777';
  let publishCalled = false;

  const fetchImpl = async (url) => {
    if (url.endsWith('/ig_proc_900/media')) {
      return new Response(JSON.stringify({ id: 'creation_err_1' }), { status: 200 });
    }
    if (url.includes('/creation_err_1?fields=status_code')) {
      return new Response(
        JSON.stringify({
          id: 'creation_err_1',
          status_code: 'ERROR',
          status: `Error processing media for token ${secretToken}`,
        }),
        { status: 200 }
      );
    }
    if (url.endsWith('/media_publish')) {
      publishCalled = true;
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeIgConfig();
  const app = createApp({ config, fetchImpl });
  const igAcc = await loginAndSeedIg(app, config, secretToken);
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/broken.jpg',
      }),
    });
    const raw = await res.text();
    const json = JSON.parse(raw);

    assert.equal(res.status, 502);
    assert.equal(json.error.code, 'MEDIA_CONTAINER_ERROR');
    assert.equal(json.error.failedStage, 'check_container_status');
    assert.equal(publishCalled, false);
    assert.equal(raw.includes(secretToken), false);
    assert.equal(json.error.historyRecord.status, 'failed');
    assert.equal(json.error.historyRecord.creationId, 'creation_err_1');
  } finally {
    await srv.close();
  }
});

test('Instagram container EXPIRED status aborts without calling /media_publish', async () => {
  let publishCalled = false;

  const fetchImpl = async (url) => {
    if (url.endsWith('/ig_proc_900/media')) {
      return new Response(JSON.stringify({ id: 'creation_exp_1' }), { status: 200 });
    }
    if (url.includes('/creation_exp_1?fields=status_code')) {
      return new Response(JSON.stringify({ id: 'creation_exp_1', status_code: 'EXPIRED' }), {
        status: 200,
      });
    }
    if (url.endsWith('/media_publish')) {
      publishCalled = true;
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeIgConfig();
  const app = createApp({ config, fetchImpl });
  const igAcc = await loginAndSeedIg(app, config);
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/expired.jpg',
      }),
    });
    const json = await res.json();

    assert.equal(res.status, 502);
    assert.equal(json.error.code, 'MEDIA_CONTAINER_EXPIRED');
    assert.equal(json.error.failedStage, 'check_container_status');
    assert.equal(publishCalled, false);
  } finally {
    await srv.close();
  }
});

test('Instagram container bounded polling times out safely if IN_PROGRESS exceeds configured timeout', async () => {
  let statusPolls = 0;
  let publishCalled = false;

  const fetchImpl = async (url) => {
    if (url.endsWith('/ig_proc_900/media')) {
      return new Response(JSON.stringify({ id: 'creation_slow_1' }), { status: 200 });
    }
    if (url.includes('/creation_slow_1?fields=status_code')) {
      statusPolls += 1;
      return new Response(JSON.stringify({ id: 'creation_slow_1', status_code: 'IN_PROGRESS' }), {
        status: 200,
      });
    }
    if (url.endsWith('/media_publish')) {
      publishCalled = true;
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeIgConfig({
    IG_CONTAINER_POLL_INTERVAL_MS: '10',
    IG_CONTAINER_POLL_TIMEOUT_MS: '35',
  });
  const app = createApp({ config, fetchImpl });
  const igAcc = await loginAndSeedIg(app, config);
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const res = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/slow.jpg',
      }),
    });
    const json = await res.json();

    assert.equal(res.status, 504);
    assert.equal(json.error.code, 'MEDIA_CONTAINER_TIMEOUT');
    assert.equal(json.error.failedStage, 'check_container_status');
    assert.equal(statusPolls >= 2 && statusPolls <= 5, true);
    assert.equal(publishCalled, false);
  } finally {
    await srv.close();
  }
});

test('Instagram publishing prevents duplicate posts on concurrent submissions and retried requests', async () => {
  let markInFlight;
  const enteredPolling = new Promise((resolve) => {
    markInFlight = resolve;
  });
  let releasePolling;
  const pollingGate = new Promise((resolve) => {
    releasePolling = resolve;
  });
  let createCalls = 0;
  let publishCalls = 0;

  const fetchImpl = async (url) => {
    if (url.endsWith('/ig_proc_900/media')) {
      createCalls += 1;
      return new Response(JSON.stringify({ id: `creation_dedupe_${createCalls}` }), { status: 200 });
    }
    if (url.includes('?fields=status_code')) {
      markInFlight();
      await pollingGate;
      return new Response(JSON.stringify({ status_code: 'FINISHED' }), { status: 200 });
    }
    if (url.endsWith('/ig_proc_900/media_publish')) {
      publishCalls += 1;
      return new Response(JSON.stringify({ id: `ig_pub_${publishCalls}` }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeIgConfig({ PUBLISH_DEDUPE_WINDOW_MS: '60000' });
  const app = createApp({ config, fetchImpl });
  const igAcc = await loginAndSeedIg(app, config);
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);
    const idempKey = 'draft-ig-key-001';

    // 1. Start initial request and wait until it is inside container polling
    const req1Promise = fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Idempotency-Key': idempKey,
      },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/once.jpg',
        caption: 'Only publish once',
      }),
    });

    await enteredPolling;

    // 2. Concurrent identical request -> 409 DUPLICATE_SUBMISSION
    const concurrentRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Idempotency-Key': idempKey,
      },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/once.jpg',
        caption: 'Only publish once',
      }),
    });
    assert.equal(concurrentRes.status, 409);
    assert.equal((await concurrentRes.json()).error.code, 'DUPLICATE_SUBMISSION');

    releasePolling();
    const res1 = await req1Promise;
    assert.equal(res1.status, 200);

    // 3. Immediate retry after completion (same idempotency key OR same payload) -> 409 DUPLICATE_SUBMISSION
    const retryRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: {
        Cookie: cookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'Idempotency-Key': idempKey,
      },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/once.jpg',
        caption: 'Only publish once',
      }),
    });
    assert.equal(retryRes.status, 409);
    assert.equal((await retryRes.json()).error.code, 'DUPLICATE_SUBMISSION');

    assert.equal(createCalls, 1);
    assert.equal(publishCalls, 1);
  } finally {
    await srv.close();
  }
});

test('Environment configuration parses polling/dedupe defaults, custom values, and rejects unsafe or invalid values', () => {
  const defaults = loadConfig({ PUBLISH_MODE: 'mock' });
  assert.equal(defaults.igContainerPollIntervalMs, 2000);
  assert.equal(defaults.igContainerPollTimeoutMs, 60000);
  assert.equal(defaults.publishDedupeWindowMs, 5000);

  const custom = loadConfig({
    PUBLISH_MODE: 'live',
    IG_CONTAINER_POLL_INTERVAL_MS: '1500',
    IG_CONTAINER_POLL_TIMEOUT_MS: '45000',
    PUBLISH_DEDUPE_WINDOW_MS: '10000',
  });
  assert.equal(custom.publishMode, 'live');
  assert.equal(custom.igContainerPollIntervalMs, 1500);
  assert.equal(custom.igContainerPollTimeoutMs, 45000);
  assert.equal(custom.publishDedupeWindowMs, 10000);

  // Reject zero, negative, NaN, mismatch, and unsafe upper bounds
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_INTERVAL_MS: '0' }), /IG_CONTAINER_POLL_INTERVAL_MS/);
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_INTERVAL_MS: '-100' }), /IG_CONTAINER_POLL_INTERVAL_MS/);
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_INTERVAL_MS: 'abc' }), /IG_CONTAINER_POLL_INTERVAL_MS/);
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_INTERVAL_MS: '70000' }), /IG_CONTAINER_POLL_INTERVAL_MS/);

  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_TIMEOUT_MS: '0' }), /IG_CONTAINER_POLL_TIMEOUT_MS/);
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_TIMEOUT_MS: '-5' }), /IG_CONTAINER_POLL_TIMEOUT_MS/);
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_TIMEOUT_MS: 'NaN' }), /IG_CONTAINER_POLL_TIMEOUT_MS/);
  assert.throws(
    () => loadConfig({ IG_CONTAINER_POLL_INTERVAL_MS: '2000', IG_CONTAINER_POLL_TIMEOUT_MS: '1000' }),
    /IG_CONTAINER_POLL_TIMEOUT_MS/
  );
  assert.throws(() => loadConfig({ IG_CONTAINER_POLL_TIMEOUT_MS: '400000' }), /IG_CONTAINER_POLL_TIMEOUT_MS/);

  assert.throws(() => loadConfig({ PUBLISH_DEDUPE_WINDOW_MS: '-1' }), /PUBLISH_DEDUPE_WINDOW_MS/);
  assert.throws(() => loadConfig({ PUBLISH_DEDUPE_WINDOW_MS: 'bad' }), /PUBLISH_DEDUPE_WINDOW_MS/);
  assert.throws(() => loadConfig({ PUBLISH_DEDUPE_WINDOW_MS: '4000000' }), /PUBLISH_DEDUPE_WINDOW_MS/);
});

test('instagramProvider uses configured poll interval and publishService respects PUBLISH_DEDUPE_WINDOW_MS at runtime', async () => {
  const sleepDurations = [];
  let statusPolls = 0;
  const igFetch = async (url) => {
    if (url.endsWith('/ig_proc_900/media')) {
      return new Response(JSON.stringify({ id: 'creation_rt_1' }), { status: 200 });
    }
    if (url.includes('/creation_rt_1?fields=status_code')) {
      statusPolls += 1;
      return new Response(
        JSON.stringify({ status_code: statusPolls === 1 ? 'IN_PROGRESS' : 'FINISHED' }),
        { status: 200 }
      );
    }
    if (url.endsWith('/ig_proc_900/media_publish')) {
      return new Response(JSON.stringify({ id: 'pub_rt_1' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const { createInstagramProvider } = await import('../src/providers/instagramProvider.js');
  const noopLogs = { addLog: () => ({ id: 'l1' }) };
  const igConfig = makeIgConfig({
    IG_CONTAINER_POLL_INTERVAL_MS: '1750',
    IG_CONTAINER_POLL_TIMEOUT_MS: '10000',
  });
  const provider = createInstagramProvider({
    config: igConfig,
    fetchImpl: igFetch,
    sleepFn: async (ms) => {
      sleepDurations.push(ms);
    },
  });

  const pubRes = await provider.publishPost({
    account: { externalAccountId: 'ig_proc_900', isMock: false },
    accessToken: 'TOK_RT_1',
    payload: { imageUrl: 'https://cdn.example.com/a.jpg', caption: 'hi' },
    mode: 'live',
    logService: noopLogs,
    historyId: null,
  });
  assert.equal(pubRes.result.publishedMediaId, 'pub_rt_1');
  assert.deepEqual(sleepDurations, [1750]);

  // Verify PUBLISH_DEDUPE_WINDOW_MS=0 allows back-to-back identical publishes when no Idempotency-Key is supplied,
  // whereas PUBLISH_DEDUPE_WINDOW_MS=5000 blocks the identical retry with 409 DUPLICATE_SUBMISSION.
  const appNoDedupe = createApp({ config: makeIgConfig({ PUBLISH_MODE: 'mock', PUBLISH_DEDUPE_WINDOW_MS: '0' }) });
  assert.equal(appNoDedupe.locals.config.publishDedupeWindowMs, 0);
  const srvZero = await startServer(appNoDedupe);
  try {
    const cookie = await loginCookie(srvZero.baseUrl);
    const conn = await (
      await fetch(`${srvZero.baseUrl}/api/oauth/mock/connect`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ platform: 'instagram' }),
      })
    ).json();
    const accId = conn.data.account.id;
    const p1 = await fetch(`${srvZero.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: accId, imageUrl: 'https://example.com/x.jpg', caption: 'repeat' }),
    });
    const p2 = await fetch(`${srvZero.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: accId, imageUrl: 'https://example.com/x.jpg', caption: 'repeat' }),
    });
    assert.equal(p1.status, 200);
    assert.equal(p2.status, 200);
  } finally {
    await srvZero.close();
  }
});
