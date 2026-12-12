import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePostForm, validateSelectedImageFile } from '../src/utils/validators.js';

const igProvider = {
  id: 'instagram',
  displayName: 'Instagram Professional',
  capabilities: {
    supportsTextOnly: false,
    supportsImageUrl: true,
    supportsImageUpload: true,
    maxCaptionLength: 2200,
  },
};

const fbProvider = {
  id: 'facebook_page',
  displayName: 'Facebook Page',
  capabilities: {
    supportsTextOnly: true,
    supportsImageUrl: true,
    supportsImageUpload: true,
    maxCaptionLength: 63206,
  },
};

test('validateSelectedImageFile accepts JPEG/JPG/PNG within limits and rejects others', () => {
  assert.equal(
    validateSelectedImageFile({ name: 'photo.jpg', type: 'image/jpeg', size: 1024 }).valid,
    true
  );
  assert.equal(
    validateSelectedImageFile({ name: 'graphic.png', type: 'image/png', size: 2048 }).valid,
    true
  );
  assert.equal(
    validateSelectedImageFile({ name: 'anim.gif', type: 'image/gif', size: 1024 }).valid,
    false
  );
  assert.equal(
    validateSelectedImageFile({ name: 'bad.webp', type: 'image/webp', size: 1024 }).valid,
    false
  );
  assert.equal(
    validateSelectedImageFile({ name: 'big.jpg', type: 'image/jpeg', size: 9 * 1024 * 1024 }, { maxSizeBytes: 8 * 1024 * 1024, maxSizeMb: 8 }).valid,
    false
  );
});

test('validatePostForm supports uploaded media for Instagram and blocks non-HTTPS only in Live Mode', () => {
  assert.equal(
    validatePostForm({ accountId: '1', provider: igProvider, mediaMode: 'text', caption: 'hi' }).valid,
    false
  );

  assert.equal(
    validatePostForm({
      accountId: '1',
      provider: igProvider,
      publishMode: 'mock',
      mediaMode: 'upload',
      uploadedMedia: { id: 'm1', isPublicHttps: false },
    }).valid,
    true
  );

  const liveLocal = validatePostForm({
    accountId: '1',
    account: { isMock: false },
    provider: igProvider,
    publishMode: 'live',
    mediaMode: 'upload',
    uploadedMedia: { id: 'm1', isPublicHttps: false },
  });
  assert.equal(liveLocal.valid, false);
  assert.match(liveLocal.errors[0], /public HTTPS/i);

  assert.equal(
    validatePostForm({
      accountId: '1',
      account: { isMock: false },
      provider: igProvider,
      publishMode: 'live',
      mediaMode: 'upload',
      uploadedMedia: { id: 'm1', isPublicHttps: true },
    }).valid,
    true
  );

  assert.equal(
    validatePostForm({
      accountId: '1',
      provider: igProvider,
      mediaMode: 'url',
      imageUrl: 'https://example.com/a.jpg',
    }).valid,
    true
  );
});

test('validatePostForm supports Facebook Page text, URL, and uploaded image modes', () => {
  assert.equal(
    validatePostForm({ accountId: '2', provider: fbProvider, mediaMode: 'text', caption: 'Hello!' }).valid,
    true
  );
  assert.equal(
    validatePostForm({ accountId: '2', provider: fbProvider, mediaMode: 'text', caption: '' }).valid,
    false
  );
  assert.equal(
    validatePostForm({
      accountId: '2',
      provider: fbProvider,
      mediaMode: 'upload',
      uploadedMedia: { id: 'm2', isPublicHttps: false },
    }).valid,
    true
  );
});
