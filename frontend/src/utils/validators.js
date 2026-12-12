export const DEFAULT_MAX_SIZE_MB = 8;
export const DEFAULT_MAX_SIZE_BYTES = DEFAULT_MAX_SIZE_MB * 1024 * 1024;
export const ALLOWED_UPLOAD_EXTENSIONS = ['.jpg', '.jpeg', '.png'];
export const ALLOWED_UPLOAD_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);

export function isValidHttpUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

/**
 * Validates a browser File-like object against configurable JPEG/JPG/PNG and size constraints.
 */
export function validateSelectedImageFile(
  file,
  { maxSizeBytes = DEFAULT_MAX_SIZE_BYTES, maxSizeMb = DEFAULT_MAX_SIZE_MB } = {}
) {
  const errors = [];
  if (!file) {
    return { valid: false, errors: ['Select a JPEG or PNG image file to upload.'] };
  }

  if (typeof file.size !== 'number' || file.size <= 0) {
    errors.push('Selected image file is empty.');
  } else if (file.size > maxSizeBytes) {
    errors.push(`Image file must not exceed ${maxSizeMb} MB.`);
  }

  const name = typeof file.name === 'string' ? file.name.trim().toLowerCase() : '';
  const hasValidExt = !name || ALLOWED_UPLOAD_EXTENSIONS.some((ext) => name.endsWith(ext));
  if (!hasValidExt) {
    errors.push('Unsupported file extension. Only JPEG, JPG, and PNG files are allowed.');
  }

  const mime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (mime && !ALLOWED_UPLOAD_MIME_TYPES.has(mime)) {
    errors.push('Unsupported file type. Only JPEG, JPG, and PNG images are allowed.');
  } else if (!mime && !name) {
    errors.push('Unsupported file type. Only JPEG, JPG, and PNG images are allowed.');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates Create Post form fields based on the selected provider's capabilities and media config.
 */
export function validatePostForm({
  accountId,
  account = null,
  provider,
  publishMode = 'mock',
  mediaMode = 'upload',
  uploadedMedia = null,
  imageUrl = '',
  caption = '',
  imageFile = null,
  mediaConfig = null,
}) {
  const errors = [];
  if (!accountId) {
    errors.push('Select an active connected account.');
  }

  const maxCaption = provider?.capabilities?.maxCaptionLength || 2200;
  const trimmedCaption = typeof caption === 'string' ? caption.trim() : '';
  if (trimmedCaption.length > maxCaption) {
    errors.push(`Content must not exceed ${maxCaption} characters.`);
  }

  const trimmedUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const supportsTextOnly = Boolean(provider?.capabilities?.supportsTextOnly);
  const supportsUpload = Boolean(provider?.capabilities?.supportsImageUpload);

  if (mediaMode === 'upload') {
    if (!supportsUpload) {
      errors.push(`${provider?.displayName || 'Selected platform'} does not support direct file upload.`);
    } else if (!uploadedMedia && !imageFile) {
      errors.push('Upload a JPEG or PNG image before publishing.');
    } else if (imageFile && !uploadedMedia) {
      const fileCheck = validateSelectedImageFile(imageFile, {
        maxSizeBytes: mediaConfig?.maxSizeBytes || DEFAULT_MAX_SIZE_BYTES,
        maxSizeMb: mediaConfig?.maxSizeMb || DEFAULT_MAX_SIZE_MB,
      });
      errors.push(...fileCheck.errors);
    }

    if (
      provider?.id === 'instagram' &&
      publishMode === 'live' &&
      !account?.isMock &&
      uploadedMedia &&
      !uploadedMedia.isPublicHttps
    ) {
      errors.push(
        'Live Instagram publishing requires public HTTPS media storage (configure S3, Cloudinary, or MEDIA_PUBLIC_BASE_URL).'
      );
    }
  } else if (mediaMode === 'url') {
    if (!trimmedUrl) {
      errors.push('Image URL is required.');
    } else if (!isValidHttpUrl(trimmedUrl)) {
      errors.push('Enter a valid http:// or https:// image URL without embedded credentials.');
    }
  } else if (mediaMode === 'text') {
    if (!supportsTextOnly) {
      errors.push(`${provider?.displayName || 'Selected platform'} requires an image.`);
    } else if (!trimmedCaption) {
      errors.push('Enter post text content before publishing.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    isUrlValidForPreview: mediaMode === 'url' && isValidHttpUrl(trimmedUrl),
  };
}
