const MAX_IG_CAPTION_LENGTH = 2200;
const MAX_FB_MESSAGE_LENGTH = 63206;

/**
 * Validates a public web URL (http:// or https://) without embedded credentials.
 */
export function validateWebUrl(rawUrl, { required = false } = {}) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return {
      valid: !required,
      errors: required ? ['Image URL is required.'] : [],
      value: '',
    };
  }

  let parsed = null;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      errors: ['Image URL must be a valid web URL (http:// or https://).'],
      value: trimmed,
    };
  }

  const errors = [];
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    errors.push('Image URL must use http:// or https://.');
  }
  if (parsed.username || parsed.password) {
    errors.push('Image URL must not include embedded credentials.');
  }

  return {
    valid: errors.length === 0,
    errors,
    value: trimmed,
  };
}

/**
 * Validates V1 & Instagram Professional PublishingRequest fields
 * (requires either imageUrl or uploaded mediaId, not raw imageFile, with optional caption).
 */
export function validatePublishPayload(payload) {
  const mediaId = typeof payload?.mediaId === 'string' ? payload.mediaId.trim() : '';
  const hasRawUrl = typeof payload?.imageUrl === 'string' && payload.imageUrl.trim().length > 0;
  const hasImageFile = Boolean(payload?.imageFile);

  if (hasImageFile) {
    return {
      valid: false,
      errors: [
        'Instagram publishing requires uploading via /api/media/upload (mediaId) or providing a public image URL.',
      ],
      value: null,
    };
  }

  const errors = [];
  let normalizedUrl = '';

  if (mediaId && hasRawUrl) {
    errors.push('Provide either an uploaded mediaId or an imageUrl, not both.');
  } else if (!mediaId) {
    const urlCheck = validateWebUrl(payload?.imageUrl, { required: true });
    errors.push(...urlCheck.errors);
    normalizedUrl = urlCheck.value;
  }

  const rawCaption = payload?.caption;
  let normalizedCaption = '';

  if (rawCaption !== undefined && rawCaption !== null) {
    if (typeof rawCaption !== 'string') {
      errors.push('Caption must be text.');
    } else {
      normalizedCaption = rawCaption.trim();
      if (normalizedCaption.length > MAX_IG_CAPTION_LENGTH) {
        errors.push(`Caption must not exceed ${MAX_IG_CAPTION_LENGTH} characters.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    value: {
      mediaId: mediaId || null,
      imageUrl: normalizedUrl,
      caption: normalizedCaption,
    },
  };
}

/**
 * Validates Facebook Page PostSubmission fields (text-only, mediaId, imageUrl, or multipart imageFile).
 */
export function validateFacebookPagePayload(payload) {
  const errors = [];
  const rawCaption = payload?.caption;
  let normalizedCaption = '';

  if (rawCaption !== undefined && rawCaption !== null) {
    if (typeof rawCaption !== 'string') {
      errors.push('Post content/caption must be text.');
    } else {
      normalizedCaption = rawCaption.trim();
      if (normalizedCaption.length > MAX_FB_MESSAGE_LENGTH) {
        errors.push(`Post content must not exceed ${MAX_FB_MESSAGE_LENGTH} characters.`);
      }
    }
  }

  const mediaId = typeof payload?.mediaId === 'string' ? payload.mediaId.trim() : '';
  const hasFile = Boolean(payload?.imageFile);
  const urlCheck = validateWebUrl(payload?.imageUrl, { required: false });
  errors.push(...urlCheck.errors);

  const mediaSourceCount = [Boolean(mediaId), Boolean(urlCheck.value), hasFile].filter(Boolean).length;
  if (mediaSourceCount > 1) {
    errors.push('Provide only one media source: mediaId, imageUrl, or imageFile.');
  }

  if (mediaSourceCount === 0 && !normalizedCaption) {
    errors.push('Facebook Page posts require text content, an image URL, or an uploaded image.');
  }

  return {
    valid: errors.length === 0,
    errors,
    value: {
      caption: normalizedCaption,
      mediaId: mediaId || null,
      imageUrl: urlCheck.value,
      imageFile: payload?.imageFile || null,
    },
  };
}
