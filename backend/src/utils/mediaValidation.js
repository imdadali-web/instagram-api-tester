import path from 'node:path';
import { AppError } from '../middleware/errorMiddleware.js';

export const ALLOWED_MEDIA_MIME_TYPES = ['image/jpeg', 'image/png'];
const ACCEPTED_RAW_MIME_TYPES = new Map([
  ['image/jpeg', 'image/jpeg'],
  ['image/jpg', 'image/jpeg'],
  ['image/png', 'image/png'],
]);
const ALLOWED_EXTENSIONS = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
]);

/**
 * Inspects binary file headers to verify JPEG or PNG magic bytes.
 */
export function detectImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    return null;
  }

  // JPEG starts with FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG starts with 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  return null;
}

/**
 * Sanitizes client-supplied filenames for display metadata only. Never used on disk.
 */
export function sanitizeOriginalFilename(rawName) {
  if (typeof rawName !== 'string' || !rawName.trim()) {
    return 'image.jpg';
  }
  const base = rawName.split(/[/\\]/).pop() || '';
  const cleaned = base
    .replace(/\.{2,}/g, '.')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[_.-]+/, '')
    .slice(0, 120);

  return cleaned || 'image.jpg';
}

/**
 * Runs 4-layer validation on uploaded image files:
 * presence/size, extension, declared MIME type, and binary magic-byte signature.
 */
export function validateUploadedImage({ file, maxSizeBytes, maxSizeMb }) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Please select a non-empty JPEG or PNG image file to upload.',
      failedStage: 'validation',
    });
  }

  if (file.buffer.length > maxSizeBytes) {
    throw new AppError({
      statusCode: 400,
      code: 'FILE_TOO_LARGE',
      message: `Image file exceeds the ${maxSizeMb} MB upload limit.`,
      failedStage: 'validation',
    });
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const expectedFromExt = ALLOWED_EXTENSIONS.get(ext);
  if (!expectedFromExt) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Unsupported file extension. Only .jpg, .jpeg, and .png files are allowed.',
      failedStage: 'validation',
    });
  }

  const normalizedMime = ACCEPTED_RAW_MIME_TYPES.get(String(file.mimetype || '').toLowerCase().trim());
  if (!normalizedMime) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Unsupported MIME type. Only JPEG, JPG, and PNG images are allowed.',
      failedStage: 'validation',
    });
  }

  const detectedMime = detectImageSignature(file.buffer);
  if (!detectedMime || detectedMime !== normalizedMime || detectedMime !== expectedFromExt) {
    throw new AppError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'File content signature does not match a valid JPEG or PNG image.',
      failedStage: 'validation',
    });
  }

  return {
    mimeType: detectedMime,
    extension: detectedMime === 'image/png' ? 'png' : 'jpg',
    byteSize: file.buffer.length,
    originalFilename: sanitizeOriginalFilename(file.originalname),
  };
}
