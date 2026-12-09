const MAX_CAPTION_LENGTH = 2200;

/**
 * Validates PublishingRequest fields (imageUrl, caption) per data-model.md.
 */
export function validatePublishPayload(payload) {
  const errors = [];
  const rawUrl = typeof payload?.imageUrl === 'string' ? payload.imageUrl.trim() : '';

  if (!rawUrl) {
    errors.push('Image URL is required.');
  } else {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      errors.push('Image URL must be a valid web URL (http:// or https://).');
    }

    if (parsed) {
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.push('Image URL must use http:// or https://.');
      }
      if (parsed.username || parsed.password) {
        errors.push('Image URL must not include embedded credentials.');
      }
    }
  }

  const rawCaption = payload?.caption;
  let normalizedCaption = '';

  if (rawCaption !== undefined && rawCaption !== null) {
    if (typeof rawCaption !== 'string') {
      errors.push('Caption must be text.');
    } else {
      normalizedCaption = rawCaption.trim();
      if (normalizedCaption.length > MAX_CAPTION_LENGTH) {
        errors.push(`Caption must not exceed ${MAX_CAPTION_LENGTH} characters.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    value: {
      imageUrl: rawUrl,
      caption: normalizedCaption,
    },
  };
}
