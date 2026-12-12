import { validateSelectedImageFile } from './validators.js';

export function createInitialUploadState(uploadedMedia = null) {
  return {
    status: uploadedMedia ? 'uploaded' : 'idle',
    progress: uploadedMedia ? 100 : 0,
    uploadedMedia,
    error: '',
  };
}

/**
 * Resolves the active image source for ImagePreviewPanel across upload and URL modes.
 */
export function resolveUploadPreviewSrc({
  mediaMode = 'upload',
  uploadedMedia = null,
  localObjectUrl = null,
  imageUrl = '',
  isUrlValidForPreview = false,
}) {
  if (mediaMode === 'upload') {
    return uploadedMedia?.previewUrl || localObjectUrl || null;
  }
  if (mediaMode === 'url' && isUrlValidForPreview) {
    return typeof imageUrl === 'string' ? imageUrl.trim() : null;
  }
  return null;
}

/**
 * Handles single-file selection or drop, client pre-validation, progress upload, and old-temp replacement cleanup.
 */
export async function handleFileSelection({
  files,
  mediaConfig = null,
  currentMedia = null,
  uploadMediaFn,
  deleteMediaFn,
  onStateChange = () => {},
}) {
  const fileList = Array.isArray(files) ? files : files ? Array.from(files) : [];
  if (fileList.length === 0) {
    return null;
  }

  if (fileList.length > 1) {
    const state = {
      status: currentMedia ? 'uploaded' : 'error',
      progress: currentMedia ? 100 : 0,
      uploadedMedia: currentMedia,
      error: 'Select or drop one image file at a time.',
    };
    onStateChange(state);
    return { ok: false, state };
  }

  const file = fileList[0];
  const validation = validateSelectedImageFile(file, {
    maxSizeBytes: mediaConfig?.maxSizeBytes,
    maxSizeMb: mediaConfig?.maxSizeMb,
  });

  if (!validation.valid) {
    const state = {
      status: currentMedia ? 'uploaded' : 'error',
      progress: currentMedia ? 100 : 0,
      uploadedMedia: currentMedia,
      error: validation.errors.join(' '),
    };
    onStateChange(state);
    return { ok: false, state };
  }

  onStateChange({
    status: 'uploading',
    progress: 0,
    uploadedMedia: currentMedia,
    error: '',
  });

  try {
    const res = await uploadMediaFn({
      file,
      onProgress: (percent) => {
        onStateChange({
          status: 'uploading',
          progress: percent,
          uploadedMedia: currentMedia,
          error: '',
        });
      },
    });

    const nextMedia = res?.data?.media || null;
    if (!nextMedia?.id) {
      throw new Error('Server did not return uploaded media details.');
    }

    if (currentMedia?.id && currentMedia.id !== nextMedia.id && typeof deleteMediaFn === 'function') {
      await deleteMediaFn(currentMedia.id).catch(() => {});
    }

    const state = {
      status: 'uploaded',
      progress: 100,
      uploadedMedia: nextMedia,
      error: '',
    };
    onStateChange(state);
    return { ok: true, state };
  } catch (err) {
    const state = {
      status: currentMedia ? 'uploaded' : 'error',
      progress: currentMedia ? 100 : 0,
      uploadedMedia: currentMedia,
      error: err?.message || 'Failed to upload image file.',
    };
    onStateChange(state);
    return { ok: false, state };
  }
}

/**
 * Removes the current temporary upload via DELETE /api/media/:id and clears local dropzone state.
 */
export async function handleRemoveMedia({ currentMedia, deleteMediaFn, onStateChange = () => {} }) {
  if (!currentMedia?.id) {
    const state = createInitialUploadState(null);
    onStateChange(state);
    return { ok: true, state };
  }

  try {
    await deleteMediaFn(currentMedia.id);
    const state = createInitialUploadState(null);
    onStateChange(state);
    return { ok: true, state };
  } catch (err) {
    const state = {
      status: 'uploaded',
      progress: 100,
      uploadedMedia: currentMedia,
      error: err?.message || 'Failed to remove uploaded image.',
    };
    onStateChange(state);
    return { ok: false, state };
  }
}
