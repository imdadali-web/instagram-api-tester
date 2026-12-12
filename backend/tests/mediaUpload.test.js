import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig, isPublicHttpsOrigin } from '../src/config/env.js';
import { createS3StorageProvider } from '../src/storage/s3StorageProvider.js';
import { createCloudinaryStorageProvider } from '../src/storage/cloudinaryStorageProvider.js';

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

function makeConfig(overrides = {}) {
  const salt = randomBytes(8).toString('hex');
  const hash = scryptSync('admin-pass-123', salt, 64).toString('hex');
  return loadConfig({
    PUBLISH_MODE: 'mock',
    DATABASE_PATH: ':memory:',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD_HASH: `${salt}:${hash}`,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    META_API_BASE_URL: 'https://graph.facebook.com/v27.0',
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

async function seedLiveAccounts(app, config) {
  const { createCryptoService } = await import('../src/services/cryptoService.js');
  const { createAccountRepo } = await import('../src/db/accountRepo.js');
  const crypto = createCryptoService({ encryptionKey: config.tokenEncryptionKey });
  const accountRepo = createAccountRepo(app.locals.db);

  const igAcc = accountRepo.upsertAccountWithCredential({
    platform: 'instagram',
    externalAccountId: 'ig_live_900',
    accountType: 'business',
    displayName: 'Live IG Studio',
    username: 'live_ig_studio',
    status: 'active',
    isMock: false,
    credential: { ...crypto.encryptToken('IG_LIVE_SECRET_TOKEN'), tokenKind: 'instagram_token' },
  });

  const fbAcc = accountRepo.upsertAccountWithCredential({
    platform: 'facebook_page',
    externalAccountId: 'fb_live_700',
    accountType: 'page',
    displayName: 'Live FB Studio Page',
    status: 'active',
    isMock: false,
    credential: { ...crypto.encryptToken('FB_LIVE_SECRET_TOKEN'), tokenKind: 'facebook_page_token' },
  });

  return { igAcc, fbAcc };
}

test('Part 1: Valid JPEG/PNG upload, 4-layer validation, path traversal, auth/CSRF, and zero path leaks', async () => {
  const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'media-p1-'));
  const config = makeConfig({
    MEDIA_STORAGE_PROVIDER: 'local',
    MEDIA_LOCAL_DIR: uploadDir,
    MEDIA_MAX_SIZE_MB: '1',
  });
  const app = createApp({ config });
  const srv = await startServer(app);

  try {
    // Unauthenticated requests are blocked (401)
    const unauthCfg = await fetch(`${srv.baseUrl}/api/media/config`);
    assert.equal(unauthCfg.status, 401);

    const unauthUploadForm = new FormData();
    unauthUploadForm.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'pic.jpg');
    const unauthUpload = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      body: unauthUploadForm,
    });
    assert.equal(unauthUpload.status, 401);

    const cookie = await loginCookie(srv.baseUrl);

    // CSRF header missing -> 403
    const noCsrfForm = new FormData();
    noCsrfForm.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'pic.jpg');
    const noCsrfRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: noCsrfForm,
    });
    assert.equal(noCsrfRes.status, 403);

    // GET /api/media/config reports constraints cleanly without leaking uploadDir
    const cfgRes = await fetch(`${srv.baseUrl}/api/media/config`, { headers: { Cookie: cookie } });
    const cfgJson = await cfgRes.json();
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgJson.data.maxSizeMb, 1);
    assert.equal(cfgJson.data.storageProvider, 'local');
    assert.equal(cfgJson.data.isPublicHttpsConfigured, false);
    assert.equal(JSON.stringify(cfgJson).includes(uploadDir), false);

    // Valid JPEG with traversal filename is neutralized and readable via authenticated preview endpoint
    const jpgForm = new FormData();
    jpgForm.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), '../../etc/passwd/my photo.jpg');
    const jpgRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: jpgForm,
    });
    const jpgJson = await jpgRes.json();
    assert.equal(jpgRes.status, 201);
    const media = jpgJson.data.media;
    assert.equal(media.mimeType, 'image/jpeg');
    assert.equal(media.status, 'temporary');
    assert.equal(media.isPublicHttps, false);
    assert.equal(media.storageKey, undefined);
    assert.equal(media.originalFilename.includes('..'), false);
    assert.equal(JSON.stringify(jpgJson).includes(uploadDir), false);

    // Valid PNG upload succeeds
    const pngForm = new FormData();
    pngForm.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'banner.png');
    const pngRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: pngForm,
    });
    assert.equal(pngRes.status, 201);

    // Preview endpoint requires auth and serves safe image headers
    const unauthContent = await fetch(`${srv.baseUrl}${media.previewUrl}`);
    assert.equal(unauthContent.status, 401);

    const contentRes = await fetch(`${srv.baseUrl}${media.previewUrl}`, { headers: { Cookie: cookie } });
    assert.equal(contentRes.status, 200);
    assert.equal(contentRes.headers.get('content-type'), 'image/jpeg');
    assert.equal(contentRes.headers.get('x-content-type-options'), 'nosniff');
    const servedBuf = Buffer.from(await contentRes.arrayBuffer());
    assert.deepEqual(servedBuf, JPEG_BYTES);

    // Disallowed extension (.gif)
    const badExtForm = new FormData();
    badExtForm.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'anim.gif');
    const badExtRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: badExtForm,
    });
    assert.equal(badExtRes.status, 400);

    // MIME spoofing: plain text disguised as JPEG + PNG bytes disguised as JPEG
    const spoofTextForm = new FormData();
    spoofTextForm.append('file', new Blob([Buffer.from('not-an-image')], { type: 'image/jpeg' }), 'fake.jpg');
    const spoofTextRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: spoofTextForm,
    });
    assert.equal(spoofTextRes.status, 400);

    const spoofPngAsJpgForm = new FormData();
    spoofPngAsJpgForm.append('file', new Blob([PNG_BYTES], { type: 'image/jpeg' }), 'spoof.jpg');
    const spoofPngAsJpgRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: spoofPngAsJpgForm,
    });
    assert.equal(spoofPngAsJpgRes.status, 400);

    // Oversized file (> 1 MB configured limit) -> 400 FILE_TOO_LARGE
    const tooBigBuf = Buffer.concat([JPEG_BYTES, Buffer.alloc(1024 * 1024 + 32)]);
    const bigForm = new FormData();
    bigForm.append('file', new Blob([tooBigBuf], { type: 'image/jpeg' }), 'huge.jpg');
    const bigRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: bigForm,
    });
    const bigJson = await bigRes.json();
    assert.equal(bigRes.status, 400);
    assert.equal(bigJson.error.code, 'FILE_TOO_LARGE');

    // Disk files correspond strictly to UUID names, never traversal paths
    const filesOnDisk = await fs.readdir(uploadDir);
    assert.equal(filesOnDisk.length, 2);
    for (const fname of filesOnDisk) {
      assert.match(fname, /^[0-9a-f-]+\.(jpg|png)$/);
    }
  } finally {
    await srv.close();
    await fs.rm(uploadDir, { recursive: true, force: true });
  }
});

test('Part 2: Storage failure cleanup, DELETE /api/media/:id, published retention, and abandoned TTL sweep', async () => {
  const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'media-p2-'));
  const config = makeConfig({
    PUBLISH_MODE: 'mock',
    MEDIA_STORAGE_PROVIDER: 'local',
    MEDIA_LOCAL_DIR: uploadDir,
    MEDIA_TEMP_TTL_HOURS: '24',
  });
  const app = createApp({ config });
  const srv = await startServer(app);

  try {
    const cookie = await loginCookie(srv.baseUrl);

    // Upload temp image and delete it (removal/replacement cleanup)
    const tempForm = new FormData();
    tempForm.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'temp.png');
    const tempRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: tempForm,
    });
    const tempMedia = (await tempRes.json()).data.media;
    assert.equal((await fs.readdir(uploadDir)).length, 1);

    const delRes = await fetch(`${srv.baseUrl}/api/media/${tempMedia.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
    });
    assert.equal(delRes.status, 200);
    assert.equal((await fs.readdir(uploadDir)).length, 0);

    // Deleted media content -> 404
    const afterDelContent = await fetch(`${srv.baseUrl}${tempMedia.previewUrl}`, { headers: { Cookie: cookie } });
    assert.equal(afterDelContent.status, 404);

    // Upload and publish -> retained, delete blocked with 400 MEDIA_ALREADY_PUBLISHED
    const mockIgRes = await fetch(`${srv.baseUrl}/api/oauth/mock/connect`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ platform: 'instagram', displayName: 'Mock IG' }),
    });
    const mockIgId = (await mockIgRes.json()).data.account.id;

    const pubForm = new FormData();
    pubForm.append('accountId', mockIgId);
    pubForm.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'keep.jpg');
    const keepRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: pubForm,
    });
    const keepMedia = (await keepRes.json()).data.media;

    const pubRes = await fetch(`${srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: mockIgId, mediaId: keepMedia.id, caption: 'Retained!' }),
    });
    assert.equal(pubRes.status, 200);

    const blockedDelRes = await fetch(`${srv.baseUrl}/api/media/${keepMedia.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
    });
    const blockedDelJson = await blockedDelRes.json();
    assert.equal(blockedDelRes.status, 400);
    assert.equal(blockedDelJson.error.code, 'MEDIA_ALREADY_PUBLISHED');
    assert.equal((await fs.readdir(uploadDir)).length, 1);

    // Stale temporary upload gets swept while published file remains untouched
    const staleForm = new FormData();
    staleForm.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'stale.png');
    const staleRes = await fetch(`${srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: staleForm,
    });
    const staleMedia = (await staleRes.json()).data.media;
    const oldTimestamp = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    app.locals.db.prepare('UPDATE uploaded_media SET created_at = ? WHERE id = ?').run(oldTimestamp, staleMedia.id);

    const sweepStats = await app.locals.mediaService.cleanupStaleTemporaryMedia();
    assert.equal(sweepStats.cleanedCount, 1);
    assert.equal((await fs.readdir(uploadDir)).length, 1);
  } finally {
    await srv.close();
    await fs.rm(uploadDir, { recursive: true, force: true });
  }

  // Storage provider save failure returns normalized STORAGE_ERROR cleanly
  const { AppError } = await import('../src/middleware/errorMiddleware.js');
  const failingApp = createApp({
    config: makeConfig({ MEDIA_STORAGE_PROVIDER: 'local', MEDIA_LOCAL_DIR: uploadDir }),
    storageProviders: {
      local: {
        metadata: { id: 'local', displayName: 'Failing Local', isPublicHttps: false, isConfigured: true },
        async save() {
          throw new AppError({
            statusCode: 500,
            code: 'STORAGE_ERROR',
            message: 'Disk full during write.',
            failedStage: 'storage',
          });
        },
        async readBuffer() {
          return Buffer.alloc(0);
        },
        async delete() {},
      },
    },
  });
  const failSrv = await startServer(failingApp);
  try {
    const cookie = await loginCookie(failSrv.baseUrl);
    const failForm = new FormData();
    failForm.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'fail.jpg');
    const failRes = await fetch(`${failSrv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: failForm,
    });
    const failJson = await failRes.json();
    assert.equal(failRes.status, 500);
    assert.equal(failJson.error.code, 'STORAGE_ERROR');
  } finally {
    await failSrv.close();
  }
});

test('Part 3: Mock publishing, Live Instagram HTTPS blocking & S3/Cloudinary success, and Live Facebook binary publishing', async () => {
  // Verify private IP / localhost guard (Finding U2)
  assert.equal(isPublicHttpsOrigin('http://localhost:5000'), false);
  assert.equal(isPublicHttpsOrigin('https://localhost:5000'), false);
  assert.equal(isPublicHttpsOrigin('https://127.0.0.1/uploads'), false);
  assert.equal(isPublicHttpsOrigin('https://192.168.1.25/uploads'), false);
  assert.equal(isPublicHttpsOrigin('https://cdn.example.com/media'), true);

  // 1. Live mode with local private storage: IG blocked upfront, FB publishes binary multipart
  const localDir = await fs.mkdtemp(path.join(os.tmpdir(), 'media-p3-local-'));
  const metaCalls = [];
  const liveLocalFetch = async (url, init) => {
    metaCalls.push({ url, method: init.method, body: init.body });
    if (url.endsWith('/fb_live_700/photos')) {
      return new Response(JSON.stringify({ post_id: 'fb_binary_post_123' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const localLiveConfig = makeConfig({
    PUBLISH_MODE: 'live',
    MEDIA_STORAGE_PROVIDER: 'local',
    MEDIA_LOCAL_DIR: localDir,
    MEDIA_PUBLIC_BASE_URL: 'https://192.168.1.50/uploads', // Private LAN IP must NOT count as public HTTPS
  });
  const localApp = createApp({ config: localLiveConfig, fetchImpl: liveLocalFetch });
  const localSrv = await startServer(localApp);

  try {
    const cookie = await loginCookie(localSrv.baseUrl);
    const { igAcc, fbAcc } = await seedLiveAccounts(localApp, localLiveConfig);

    // Upload image to local storage
    const form = new FormData();
    form.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'local-only.png');
    const upRes = await fetch(`${localSrv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: form,
    });
    const localMedia = (await upRes.json()).data.media;
    assert.equal(localMedia.isPublicHttps, false);

    // Mutual exclusivity check (mediaId + imageUrl rejected)
    const conflictRes = await fetch(`${localSrv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        accountId: igAcc.id,
        mediaId: localMedia.id,
        imageUrl: 'https://example.com/a.jpg',
      }),
    });
    assert.equal(conflictRes.status, 400);

    // Live Instagram blocked with 400 PUBLIC_HTTPS_STORAGE_REQUIRED and zero Meta API calls
    const igBlockRes = await fetch(`${localSrv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: igAcc.id, mediaId: localMedia.id, caption: 'Blocked IG' }),
    });
    const igBlockJson = await igBlockRes.json();
    assert.equal(igBlockRes.status, 400);
    assert.equal(igBlockJson.error.code, 'PUBLIC_HTTPS_STORAGE_REQUIRED');
    assert.equal(metaCalls.length, 0);

    // Live Facebook Page succeeds with binary FormData read from local storage
    const fbOkRes = await fetch(`${localSrv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: fbAcc.id, mediaId: localMedia.id, caption: 'FB Binary' }),
    });
    const fbOkJson = await fbOkRes.json();
    assert.equal(fbOkRes.status, 200);
    assert.equal(fbOkJson.data.result.publishedMediaId, 'fb_binary_post_123');
    assert.equal(fbOkJson.data.historyRecord.mediaId, localMedia.id);
    assert.equal(metaCalls.length, 1);
    assert.equal(metaCalls[0].body instanceof FormData, true);
  } finally {
    await localSrv.close();
    await fs.rm(localDir, { recursive: true, force: true });
  }

  // 2. Live Instagram succeeds when S3 HTTPS storage provider is active (using mocked fetchImpl)
  const s3MetaCalls = [];
  const s3FetchImpl = async (url, init) => {
    if (url.includes('.s3.')) {
      return new Response('', { status: 200 });
    }
    s3MetaCalls.push({ url, body: init.body });
    if (url.endsWith('/ig_live_900/media')) {
      return new Response(JSON.stringify({ id: 'ig_creation_s3_1' }), { status: 200 });
    }
    if (url.includes('/ig_creation_s3_1?fields=status_code')) {
      return new Response(JSON.stringify({ id: 'ig_creation_s3_1', status_code: 'FINISHED' }), {
        status: 200,
      });
    }
    if (url.endsWith('/ig_live_900/media_publish')) {
      return new Response(JSON.stringify({ id: 'ig_media_s3_1' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const s3Config = makeConfig({
    PUBLISH_MODE: 'live',
    MEDIA_STORAGE_PROVIDER: 's3',
    S3_BUCKET: 'my-media-bucket',
    S3_REGION: 'us-east-1',
    S3_ACCESS_KEY_ID: 'AKIATESTKEYID123',
    S3_SECRET_ACCESS_KEY: 'SUPER_SECRET_S3_KEY_VALUE',
    S3_PUBLIC_BASE_URL: 'https://cdn.example.com',
  });
  const s3App = createApp({ config: s3Config, fetchImpl: s3FetchImpl });
  const s3Srv = await startServer(s3App);

  try {
    const cookie = await loginCookie(s3Srv.baseUrl);
    const { igAcc } = await seedLiveAccounts(s3App, s3Config);

    const form = new FormData();
    form.append('file', new Blob([JPEG_BYTES], { type: 'image/jpeg' }), 'cloud-ig.jpg');
    const upRes = await fetch(`${s3Srv.baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-Requested-With': 'XMLHttpRequest' },
      body: form,
    });
    const s3Media = (await upRes.json()).data.media;
    assert.equal(upRes.status, 201);
    assert.equal(s3Media.isPublicHttps, true);
    assert.match(s3Media.publicUrl, /^https:\/\/cdn\.example\.com\/uploads\/.+\.jpg$/);

    const pubRes = await fetch(`${s3Srv.baseUrl}/api/posts/publish`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ accountId: igAcc.id, mediaId: s3Media.id, caption: 'S3 IG post' }),
    });
    const pubJson = await pubRes.json();
    assert.equal(pubRes.status, 200);
    assert.equal(pubJson.data.result.publishedMediaId, 'ig_media_s3_1');
    assert.equal(pubJson.data.historyRecord.mediaId, s3Media.id);
    assert.equal(s3MetaCalls[0].body.includes(encodeURIComponent(s3Media.publicUrl)), true);
  } finally {
    await s3Srv.close();
  }

  // 3. Direct unit check of S3 & Cloudinary provider signing + secure URL generation
  const s3Provider = createS3StorageProvider({
    config: s3Config,
    fetchImpl: async (url, init) => {
      assert.match(init.headers.Authorization, /^AWS4-HMAC-SHA256 /);
      return new Response('', { status: 200 });
    },
  });
  const s3Saved = await s3Provider.save({ storedFilename: 'abc.jpg', buffer: JPEG_BYTES, mimeType: 'image/jpeg' });
  assert.equal(s3Saved.isPublicHttps, true);

  const cloudProvider = createCloudinaryStorageProvider({
    config: makeConfig({
      CLOUDINARY_CLOUD_NAME: 'demo-cloud',
      CLOUDINARY_API_KEY: '12345',
      CLOUDINARY_API_SECRET: 'cloud_secret_abc',
    }),
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          public_id: 'social-studio-media/xyz',
          secure_url: 'https://res.cloudinary.com/demo-cloud/image/upload/v1/social-studio-media/xyz.png',
        }),
        { status: 200 }
      ),
  });
  const cloudSaved = await cloudProvider.save({
    storedFilename: 'xyz.png',
    buffer: PNG_BYTES,
    mimeType: 'image/png',
  });
  assert.equal(cloudSaved.isPublicHttps, true);
  assert.match(cloudSaved.publicUrl, /^https:\/\/res\.cloudinary\.com\//);
});
