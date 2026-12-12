import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function makeConfig(overrides = {}) {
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
    SCHEDULER_POLL_INTERVAL_MS: '0',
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

async function loginCookie(baseUrl) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ username: 'admin', password: 'admin-pass-123' }),
  });
  return res.headers.get('set-cookie')?.split(';')[0] || '';
}

async function seedAccounts(app, config, { fbToken = 'FB_SCHED_SECRET_1', igToken = 'IG_SCHED_SECRET_2' } = {}) {
  const { createCryptoService } = await import('../src/services/cryptoService.js');
  const { createAccountRepo } = await import('../src/db/accountRepo.js');
  const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
  const repo = createAccountRepo(app.locals.db);

  const fbAcc = repo.upsertAccountWithCredential({
    platform: 'facebook_page',
    externalAccountId: 'fb_sched_100',
    accountType: 'page',
    displayName: 'Ads4Ai',
    status: 'active',
    isMock: false,
    grantedScopes: ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
    credential: { ...crypto.encryptToken(fbToken), tokenKind: 'facebook_page_token', tokenExpiresAt: null },
  });

  const igAcc = repo.upsertAccountWithCredential({
    platform: 'instagram',
    externalAccountId: 'ig_sched_200',
    accountType: 'business',
    displayName: 'Ads',
    username: 'adswithai',
    status: 'active',
    isMock: false,
    grantedScopes: ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'],
    credential: { ...crypto.encryptToken(igToken), tokenKind: 'instagram_token', tokenExpiresAt: null },
  });

  return { fbAcc, igAcc };
}

test('Scheduled posts API validates UTC inputs, enforces auth/CSRF, filters date ranges, edits, cancels, and protects scheduled media', async () => {
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sched-media-'));
  const config = makeConfig({
    MEDIA_STORAGE_PROVIDER: 'local',
    MEDIA_LOCAL_DIR: localDir,
  });
  const app = createApp({ config, autoStartScheduler: false });
  const { fbAcc, igAcc } = await seedAccounts(app, config);
  const srv = await startServer(app);

  try {
    // 1. Auth & CSRF enforcement
    const unauth = await fetch(`${srv.baseUrl}/api/scheduled-posts`);
    assert.equal(unauth.status, 401);

    const cookie = await loginCookie(srv.baseUrl);
    const noCsrf = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: fbAcc.id, caption: 'No csrf', scheduledAt: '2099-05-01T10:00:00Z' }),
    });
    assert.equal(noCsrf.status, 403);

    // 2. Reject past schedule time
    const pastRes = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: fbAcc.id,
        caption: 'Past post',
        scheduledAt: '2020-01-01T00:00:00.000Z',
      }),
    });
    assert.equal(pastRes.status, 400);

    // 3. Upload local image -> blocked for Live IG schedule without public HTTPS, allowed for FB
    const form = new FormData();
    form.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'sched.jpg');
    const uploadedMedia = (
      await (
        await fetch(`${srv.baseUrl}/api/media/upload`, {
          method: 'POST',
          headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
          body: form,
        })
      ).json()
    ).data.media;

    const igLocalBlock = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        mediaId: uploadedMedia.id,
        caption: 'Should block non-HTTPS',
        scheduledAt: '2099-06-15T12:00:00Z',
      }),
    });
    assert.equal(igLocalBlock.status, 400);
    assert.equal((await igLocalBlock.json()).error.code, 'PUBLIC_HTTPS_STORAGE_REQUIRED');

    // 4. Schedule FB post with uploaded media using timezone offset -> persisted canonically in UTC
    const fbSchedRes = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: fbAcc.id,
        mediaId: uploadedMedia.id,
        caption: 'Scheduled FB photo',
        scheduledAt: '2099-05-10T15:30:00+05:30',
      }),
    });
    const fbSchedJson = await fbSchedRes.json();
    assert.equal(fbSchedRes.status, 201);
    const createdPost = fbSchedJson.data.scheduledPost;
    assert.equal(createdPost.scheduledAt, '2099-05-10T10:00:00.000Z');
    assert.equal(createdPost.status, 'pending');
    assert.equal(createdPost.postType, 'image_upload');

    // 5. Temporary media linked to pending scheduled post must survive TTL stale cleanup
    app.locals.db
      .prepare('UPDATE uploaded_media SET created_at = ? WHERE id = ?')
      .run('2020-01-01T00:00:00.000Z', uploadedMedia.id);
    const sweepStats = await app.locals.mediaService.cleanupStaleTemporaryMedia();
    assert.equal(sweepStats.cleanedCount, 0);

    // 6b. Reject unknown (404 ACCOUNT_NOT_FOUND) and disconnected (400 ACCOUNT_NOT_ACTIVE) accounts
    const missingAccRes = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: 'non-existent-account-id',
        caption: 'Missing acc',
        scheduledAt: '2099-05-15T10:00:00Z',
      }),
    });
    assert.equal(missingAccRes.status, 404);
    assert.equal((await missingAccRes.json()).error.code, 'ACCOUNT_NOT_FOUND');

    app.locals.db.prepare('UPDATE connected_accounts SET status = ? WHERE id = ?').run('disconnected', fbAcc.id);
    const disconnectedAccRes = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: fbAcc.id,
        caption: 'Disconnected acc',
        scheduledAt: '2099-05-15T10:00:00Z',
      }),
    });
    assert.equal(disconnectedAccRes.status, 400);
    assert.equal((await disconnectedAccRes.json()).error.code, 'ACCOUNT_NOT_ACTIVE');
    app.locals.db.prepare('UPDATE connected_accounts SET status = ? WHERE id = ?').run('active', fbAcc.id);

    // 7. Schedule second IG post with public URL, test calendar filters (date, platform, accountId, status), edit FB post, and cancel IG post
    const igSchedRes = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/sample.jpg',
        caption: 'Scheduled IG URL',
        scheduledAt: '2099-06-20T08:00:00.000Z',
      }),
    });
    assert.equal(igSchedRes.status, 201);
    const igPost = (await igSchedRes.json()).data.scheduledPost;

    const rangeMay = await (
      await fetch(
        `${srv.baseUrl}/api/scheduled-posts?start=2099-05-01T00:00:00.000Z&end=2099-05-31T23:59:59.999Z`,
        { headers: { Cookie: cookie } }
      )
    ).json();
    assert.equal(rangeMay.data.scheduledPosts.length, 1);
    assert.equal(rangeMay.data.scheduledPosts[0].id, createdPost.id);

    const byPlatformIg = await (
      await fetch(`${srv.baseUrl}/api/scheduled-posts?platform=instagram`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(byPlatformIg.data.scheduledPosts.length, 1);
    assert.equal(byPlatformIg.data.scheduledPosts[0].id, igPost.id);

    const byAccountFb = await (
      await fetch(`${srv.baseUrl}/api/scheduled-posts?accountId=${fbAcc.id}&status=pending`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(byAccountFb.data.scheduledPosts.length, 1);
    assert.equal(byAccountFb.data.scheduledPosts[0].id, createdPost.id);

    const patchRes = await fetch(`${srv.baseUrl}/api/scheduled-posts/${createdPost.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        caption: 'Edited scheduled caption',
        scheduledAt: '2099-05-12T09:15:00.000Z',
      }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).data.scheduledPost.caption, 'Edited scheduled caption');

    const cancelRes = await fetch(`${srv.baseUrl}/api/scheduled-posts/${igPost.id}/cancel`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal((await cancelRes.json()).data.scheduledPost.status, 'cancelled');

    const byStatusCancelled = await (
      await fetch(`${srv.baseUrl}/api/scheduled-posts?status=cancelled`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(byStatusCancelled.data.scheduledPosts.length, 1);
    assert.equal(byStatusCancelled.data.scheduledPosts[0].id, igPost.id);

    // Duplicate scheduled usage of an already-attached temporary mediaId returns 409 DUPLICATE_SUBMISSION
    const dupMediaSched = await fetch(`${srv.baseUrl}/api/scheduled-posts`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: fbAcc.id,
        mediaId: uploadedMedia.id,
        caption: 'Should reject shared mediaId',
        scheduledAt: '2099-05-14T10:00:00.000Z',
      }),
    });
    assert.equal(dupMediaSched.status, 409);
    assert.equal((await dupMediaSched.json()).error.code, 'DUPLICATE_SUBMISSION');

    // Overview endpoint exposes real SQLite scheduled queue counts
    const overviewRes = await (
      await fetch(`${srv.baseUrl}/api/overview`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(overviewRes.data.scheduledStats.pending, 1);
    assert.equal(overviewRes.data.scheduledStats.cancelled, 1);

    // Editing a cancelled post returns 409 SCHEDULED_POST_LOCKED
    const lockedPatch = await fetch(`${srv.baseUrl}/api/scheduled-posts/${igPost.id}`, {
      method: 'PATCH',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ caption: 'Should fail' }),
    });
    assert.equal(lockedPatch.status, 409);
  } finally {
    await srv.close();
    await fs.rm(localDir, { recursive: true, force: true });
  }
});

test('Background scheduler publishes due Facebook & Instagram jobs, prevents concurrent duplicates, and preserves history without exposing tokens', async () => {
  const fbToken = 'FB_BG_SECRET_999';
  const igToken = 'IG_BG_SECRET_888';
  let igStatusPolls = 0;
  let fbCalls = 0;
  let igPublishCalls = 0;
  let releaseFbGate;
  const fbGate = new Promise((r) => {
    releaseFbGate = r;
  });

  const fetchImpl = async (url) => {
    if (url.endsWith('/fb_sched_100/feed')) {
      fbCalls += 1;
      await fbGate;
      return new Response(JSON.stringify({ id: 'fb_sched_post_55' }), { status: 200 });
    }
    if (url.endsWith('/ig_sched_200/media')) {
      return new Response(JSON.stringify({ id: 'ig_sched_creation_77' }), { status: 200 });
    }
    if (url.includes('/ig_sched_creation_77?fields=status_code')) {
      igStatusPolls += 1;
      return new Response(
        JSON.stringify({ status_code: igStatusPolls < 2 ? 'IN_PROGRESS' : 'FINISHED' }),
        { status: 200 }
      );
    }
    if (url.endsWith('/ig_sched_200/media_publish')) {
      igPublishCalls += 1;
      return new Response(JSON.stringify({ id: 'ig_sched_media_88' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const config = makeConfig({ SCHEDULER_POLL_INTERVAL_MS: '0' });
  const app = createApp({ config, fetchImpl, autoStartScheduler: false });
  const { fbAcc, igAcc } = await seedAccounts(app, config, { fbToken, igToken });

  const dueIso = new Date(Date.now() - 5000).toISOString();
  const fbJob = app.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Due FB post',
    scheduledAt: dueIso,
  });
  const igJob = app.locals.scheduledPostRepo.createScheduledPost({
    accountId: igAcc.id,
    platform: 'instagram',
    accountLabel: 'Ads (@adswithai)',
    postType: 'image_url',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/ig.jpg',
    mediaReference: 'https://res.cloudinary.com/demo/image/upload/v1/ig.jpg',
    caption: 'Due IG post',
    scheduledAt: dueIso,
  });

  // Trigger two concurrent runOnce() ticks while FB call pauses at gate
  const tick1Promise = app.locals.schedulerWorker.runOnce();
  await new Promise((r) => setTimeout(r, 20));
  const tick2 = await app.locals.schedulerWorker.runOnce();
  assert.equal(tick2.skipped, true);

  releaseFbGate();
  const tick1 = await tick1Promise;
  assert.equal(tick1.published, 2);
  assert.equal(fbCalls, 1);
  assert.equal(igPublishCalls, 1);

  const srv = await startServer(app);
  try {
    const cookie = await loginCookie(srv.baseUrl);
    const fbDetail = await (
      await fetch(`${srv.baseUrl}/api/scheduled-posts/${fbJob.id}`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(fbDetail.data.scheduledPost.status, 'published');
    assert.equal(fbDetail.data.scheduledPost.publishedMediaId, 'fb_sched_post_55');
    assert.ok(fbDetail.data.scheduledPost.publishedAt);
    assert.equal(fbDetail.data.historyRecord.status, 'success');

    const igDetail = await (
      await fetch(`${srv.baseUrl}/api/scheduled-posts/${igJob.id}`, { headers: { Cookie: cookie } })
    ).json();
    assert.equal(igDetail.data.scheduledPost.status, 'published');
    assert.equal(igDetail.data.scheduledPost.publishedMediaId, 'ig_sched_media_88');
    assert.equal(igDetail.data.logs.length, 4);
    assert.equal(igDetail.data.logs[3].operation, 'Execute Scheduled Post');

    const logsText = await (await fetch(`${srv.baseUrl}/api/logs`, { headers: { Cookie: cookie } })).text();
    assert.equal(logsText.includes(fbToken), false);
    assert.equal(logsText.includes(igToken), false);
  } finally {
    await srv.close();
  }
});

test('Scheduler handles transient retries, deterministic expired-token failures, manual retry, and crash recovery across server restarts', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sched-recover-'));
  const dbFile = path.join(tempDir, 'sched.db');
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  const baseEnv = {
    PUBLISH_MODE: 'live',
    DATABASE_PATH: dbFile,
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    META_API_BASE_URL: 'https://graph.facebook.com/v27.0',
    SCHEDULER_POLL_INTERVAL_MS: '0',
  };

  let mode = 'transient';
  const fetchImpl = async (url) => {
    if (url.endsWith('/fb_sched_100/feed')) {
      if (mode === 'transient') {
        return new Response(JSON.stringify({ error: { message: 'Temporary Meta 502 error' } }), { status: 502 });
      }
      if (mode === 'expired') {
        return new Response(
          JSON.stringify({ error: { message: 'Token invalidated', code: 190, error_subcode: 460 } }),
          { status: 400 }
        );
      }
      return new Response(JSON.stringify({ id: 'fb_recovered_post_1' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  // App instance 1: transient failures exhaust bounded retries -> failed; interrupted processing job persisted
  const config1 = makeConfig(baseEnv);
  const app1 = createApp({
    config: config1,
    fetchImpl,
    autoStartScheduler: false,
    schedulerRetryBackoffMs: 1,
  });
  const { fbAcc } = await seedAccounts(app1, config1);

  const retryJob = app1.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Transient failure post',
    scheduledAt: new Date(Date.now() - 2000).toISOString(),
    maxRetries: 1,
  });

  // Attempt 1 (retryCount 0 -> 1, still pending with nextRetryAt)
  const r1 = await app1.locals.schedulerWorker.runOnce();
  assert.equal(r1.retried, 1);
  let row = app1.locals.scheduledPostRepo.findById(retryJob.id);
  assert.equal(row.status, 'pending');
  assert.equal(row.retryCount, 1);
  assert.equal(row.publishedAt, null);

  await new Promise((r) => setTimeout(r, 15));
  // Attempt 2 (retryCount 1 === maxRetries 1 -> failed)
  const r2 = await app1.locals.schedulerWorker.runOnce();
  assert.equal(r2.failed, 1);
  row = app1.locals.scheduledPostRepo.findById(retryJob.id);
  assert.equal(row.status, 'failed');
  assert.equal(row.publishedAt, null);

  // Create an orphaned 'processing' row and a due 'pending' row before restart
  const stuckJob = app1.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Interrupted before restart',
    scheduledAt: new Date(Date.now() - 1000).toISOString(),
  });
  assert.equal(app1.locals.scheduledPostRepo.claimForProcessing(stuckJob.id), true);

  const pendingAfterRestartJob = app1.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Pending recovery post',
    scheduledAt: new Date(Date.now() - 1000).toISOString(),
  });

  app1.locals.db.close();

  // App instance 2 (reopened SQLite DB): recovers stuck 'processing' -> 'failed' (no dupes) AND publishes due pending job!
  mode = 'success';
  const app2 = createApp({ config: loadConfig(baseEnv), fetchImpl, autoStartScheduler: true });
  await new Promise((r) => setTimeout(r, 120));

  try {
    const recoveredStuck = app2.locals.scheduledPostRepo.findById(stuckJob.id);
    assert.equal(recoveredStuck.status, 'failed');
    assert.match(recoveredStuck.errorMessage, /restarted/i);

    const recoveredPending = app2.locals.scheduledPostRepo.findById(pendingAfterRestartJob.id);
    assert.equal(recoveredPending.status, 'published');
    assert.equal(recoveredPending.publishedMediaId, 'fb_recovered_post_1');

    // Manual retry via HTTP API on the failed retryJob now succeeds
    const srv = await startServer(app2);
    try {
      const cookie = await loginCookie(srv.baseUrl);
      const retryApiRes = await fetch(`${srv.baseUrl}/api/scheduled-posts/${retryJob.id}/retry`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({}),
      });
      assert.equal(retryApiRes.status, 200);
      await new Promise((r) => setTimeout(r, 80));

      const afterRetry = app2.locals.scheduledPostRepo.findById(retryJob.id);
      assert.equal(afterRetry.status, 'published');

      // Deterministic expired-token check marks account expired AND fails scheduled post without retries
      mode = 'expired';
      const expJob = app2.locals.scheduledPostRepo.createScheduledPost({
        accountId: fbAcc.id,
        platform: 'facebook_page',
        accountLabel: 'Ads4Ai',
        postType: 'text',
        caption: 'Expired token post',
        scheduledAt: new Date(Date.now() - 1000).toISOString(),
        maxRetries: 2,
      });
      await app2.locals.schedulerWorker.runOnce();
      const afterExp = app2.locals.scheduledPostRepo.findById(expJob.id);
      assert.equal(afterExp.status, 'failed');
      assert.equal(afterExp.retryCount, 1);
      assert.equal(app2.locals.db.prepare('SELECT status FROM connected_accounts WHERE id = ?').get(fbAcc.id).status, 'expired');
    } finally {
      await srv.close();
    }
  } finally {
    app2.locals.stopScheduler();
    app2.locals.db.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('Atomic claimForProcessing rejects double-claims, DB persists pending future posts across reopen, and expired processing locks recover without restart', async () => {
  assert.throws(
    () =>
      makeConfig({
        SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS: '500',
      }),
    /Invalid SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS/
  );

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sched-lock-'));
  const dbPath = path.join(tempDir, 'lock-test.db');
  const futureAt = '2099-08-01T12:00:00.000Z';

  const cfg1 = makeConfig({
    DATABASE_PATH: dbPath,
    SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS: '5000',
  });
  const app1 = createApp({ config: cfg1, autoStartScheduler: false });
  const { fbAcc } = await seedAccounts(app1, cfg1);

  const futurePending = app1.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Future persisted pending post',
    scheduledAt: futureAt,
  });

  const hungLockJob = app1.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Hung worker lock',
    scheduledAt: new Date(Date.now() - 20000).toISOString(),
  });

  // Direct atomic claim test: first claim succeeds, second simultaneous claim fails
  assert.equal(app1.locals.scheduledPostRepo.claimForProcessing(hungLockJob.id), true);
  assert.equal(app1.locals.scheduledPostRepo.claimForProcessing(hungLockJob.id), false);

  // Simulate lock age > 5000ms without restarting worker
  const staleUpdatedAt = new Date(Date.now() - 12000).toISOString();
  app1.locals.db.prepare('UPDATE scheduled_posts SET updated_at = ? WHERE id = ?').run(staleUpdatedAt, hungLockJob.id);

  // Freshly claimed job (< 5000ms) must NOT be prematurely expired
  const freshLockJob = app1.locals.scheduledPostRepo.createScheduledPost({
    accountId: fbAcc.id,
    platform: 'facebook_page',
    accountLabel: 'Ads4Ai',
    postType: 'text',
    caption: 'Active recent lock',
    scheduledAt: new Date(Date.now() - 1000).toISOString(),
  });
  assert.equal(app1.locals.scheduledPostRepo.claimForProcessing(freshLockJob.id), true);

  const tickStats = await app1.locals.schedulerWorker.runOnce();
  assert.equal(tickStats.expiredLocksRecovered, 1);

  const expiredRow = app1.locals.scheduledPostRepo.findById(hungLockJob.id);
  assert.equal(expiredRow.status, 'failed');
  assert.match(expiredRow.errorMessage, /lock expired/i);

  const activeRow = app1.locals.scheduledPostRepo.findById(freshLockJob.id);
  assert.equal(activeRow.status, 'processing');

  app1.locals.db.close();

  // Reopen SQLite file without autoStartScheduler and confirm future pending post persisted intact
  const cfg2 = makeConfig({
    DATABASE_PATH: dbPath,
    SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS: '5000',
  });
  const app2 = createApp({ config: cfg2, autoStartScheduler: false });
  try {
    const persisted = app2.locals.scheduledPostRepo.findById(futurePending.id);
    assert.ok(persisted);
    assert.equal(persisted.status, 'pending');
    assert.equal(persisted.scheduledAt, futureAt);
    assert.equal(persisted.caption, 'Future persisted pending post');
  } finally {
    app2.locals.db.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});
