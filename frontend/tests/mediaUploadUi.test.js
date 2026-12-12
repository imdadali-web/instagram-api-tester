import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialUploadState,
  handleFileSelection,
  handleRemoveMedia,
  resolveUploadPreviewSrc,
} from '../src/utils/mediaUploadState.js';

test('handleFileSelection rejects invalid MIME types and multi-file drops without calling upload', async () => {
  const states = [];
  let uploadCalled = false;

  const invalidType = await handleFileSelection({
    files: [{ name: 'doc.pdf', type: 'application/pdf', size: 1024 }],
    uploadMediaFn: async () => {
      uploadCalled = true;
    },
    onStateChange: (s) => states.push(s),
  });

  assert.equal(invalidType.ok, false);
  assert.equal(uploadCalled, false);
  assert.match(states.at(-1).error, /JPEG, JPG, and PNG/i);

  const multiDrop = await handleFileSelection({
    files: [
      { name: 'a.jpg', type: 'image/jpeg', size: 512 },
      { name: 'b.png', type: 'image/png', size: 512 },
    ],
    uploadMediaFn: async () => {
      uploadCalled = true;
    },
    onStateChange: (s) => states.push(s),
  });

  assert.equal(multiDrop.ok, false);
  assert.equal(uploadCalled, false);
  assert.match(states.at(-1).error, /one image file/i);
});

test('handleFileSelection tracks progress, resolves preview URL, and deletes replaced temporary upload', async () => {
  const states = [];
  const deletedIds = [];

  const first = await handleFileSelection({
    files: [{ name: 'first.jpg', type: 'image/jpeg', size: 2048 }],
    mediaConfig: { maxSizeBytes: 8 * 1024 * 1024, maxSizeMb: 8 },
    uploadMediaFn: async ({ onProgress }) => {
      onProgress(50);
      return {
        data: {
          media: {
            id: 'media-1',
            originalFilename: 'first.jpg',
            previewUrl: '/api/media/media-1/content',
            isPublicHttps: false,
          },
        },
      };
    },
    onStateChange: (s) => states.push(s),
  });

  assert.equal(first.ok, true);
  assert.equal(first.state.uploadedMedia.id, 'media-1');
  assert.equal(
    resolveUploadPreviewSrc({
      mediaMode: 'upload',
      uploadedMedia: first.state.uploadedMedia,
    }),
    '/api/media/media-1/content'
  );

  const replacement = await handleFileSelection({
    files: [{ name: 'second.png', type: 'image/png', size: 4096 }],
    currentMedia: first.state.uploadedMedia,
    uploadMediaFn: async () => ({
      data: {
        media: {
          id: 'media-2',
          originalFilename: 'second.png',
          previewUrl: '/api/media/media-2/content',
          isPublicHttps: true,
        },
      },
    }),
    deleteMediaFn: async (id) => {
      deletedIds.push(id);
    },
    onStateChange: (s) => states.push(s),
  });

  assert.equal(replacement.ok, true);
  assert.equal(replacement.state.uploadedMedia.id, 'media-2');
  assert.deepEqual(deletedIds, ['media-1']);
});

test('handleFileSelection surfaces upload errors cleanly without losing previous media', async () => {
  const prevMedia = { id: 'media-keep', previewUrl: '/api/media/media-keep/content' };
  const states = [];

  const result = await handleFileSelection({
    files: [{ name: 'retry.jpg', type: 'image/jpeg', size: 1024 }],
    currentMedia: prevMedia,
    uploadMediaFn: async () => {
      throw new Error('Server storage unreachable');
    },
    onStateChange: (s) => states.push(s),
  });

  assert.equal(result.ok, false);
  assert.equal(result.state.uploadedMedia.id, 'media-keep');
  assert.match(states.at(-1).error, /storage unreachable/i);
});

test('handleRemoveMedia invokes DELETE /api/media/:id and resets state', async () => {
  const deleted = [];
  let latestState = createInitialUploadState({ id: 'media-del', previewUrl: '/api/media/media-del/content' });

  const res = await handleRemoveMedia({
    currentMedia: latestState.uploadedMedia,
    deleteMediaFn: async (id) => {
      deleted.push(id);
    },
    onStateChange: (s) => {
      latestState = s;
    },
  });

  assert.equal(res.ok, true);
  assert.deepEqual(deleted, ['media-del']);
  assert.equal(latestState.status, 'idle');
  assert.equal(latestState.uploadedMedia, null);
});
