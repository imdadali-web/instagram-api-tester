const MAX_CAPTION_LENGTH = 2200;

/**
 * Validates client-side PublishingRequest fields per data-model.md.
 */
export function validatePublishForm({ imageUrl, caption }) {
  const errors = [];
  const trimmedUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';

  if (!trimmedUrl) {
    errors.push('Image URL is required.');
  } else {
    let parsed;
    try {
      parsed = new URL(trimmedUrl);
    } catch {
      errors.push('Enter a valid web URL starting with http:// or https://.');
    }

    if (parsed) {
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.push('Image URL must use http:// or https://.');
      }
      if (parsed.username || parsed.password) {
        errors.push('Image URL must not contain embedded credentials.');
      }
    }
  }

  const normalizedCaption = typeof caption === 'string' ? caption.trim() : '';
  if (normalizedCaption.length > MAX_CAPTION_LENGTH) {
    errors.push(`Caption cannot exceed ${MAX_CAPTION_LENGTH} characters.`);
  }

  return {
    valid: errors.length === 0,
    errors,
    isUrlValidForPreview: Boolean(
      trimmedUrl &&
        (() => {
          try {
            const u = new URL(trimmedUrl);
            return (u.protocol === 'http:' || u.protocol === 'https:') && !u.username && !u.password;
          } catch {
            return false;
          }
        })()
    ),
  };
}
