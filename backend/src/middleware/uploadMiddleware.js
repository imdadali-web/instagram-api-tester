import multer from 'multer';
import { AppError } from './errorMiddleware.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(
        new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Uploaded file must be a JPEG, PNG, WebP, or GIF image.',
          failedStage: 'validation',
        })
      );
      return;
    }
    cb(null, true);
  },
});

/**
 * Handles optional single multipart image upload (imageFile) while passing JSON requests through.
 */
export function uploadImageMiddleware(req, res, next) {
  const contentType = req.get('content-type') || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return next();
  }

  return upload.single('imageFile')(req, res, (err) => {
    if (!err) {
      return next();
    }
    if (err instanceof AppError) {
      return next(err);
    }
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(
        new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Uploaded image file must not exceed 10 MB.',
          failedStage: 'validation',
        })
      );
    }
    return next(
      new AppError({
        statusCode: 400,
        code: 'UPLOAD_ERROR',
        message: err?.message || 'Invalid multipart image upload.',
        failedStage: 'validation',
      })
    );
  });
}

/**
 * Creates configurable single-file multipart middleware for POST /api/media/upload (field: "file").
 * Detailed extension, MIME, and binary signature checks run next in mediaValidation.
 */
export function createMediaUploadMiddleware({ maxSizeBytes, maxSizeMb }) {
  const mediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxSizeBytes,
      files: 1,
    },
  });

  return function mediaUploadMiddleware(req, res, next) {
    const contentType = req.get('content-type') || '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      return next(
        new AppError({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Upload requests must use multipart/form-data.',
          failedStage: 'validation',
        })
      );
    }

    return mediaUpload.single('file')(req, res, (err) => {
      if (!err) {
        return next();
      }
      if (err instanceof AppError) {
        return next(err);
      }
      if (err?.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError({
            statusCode: 400,
            code: 'FILE_TOO_LARGE',
            message: `Image file exceeds the ${maxSizeMb} MB upload limit.`,
            failedStage: 'validation',
          })
        );
      }
      if (err?.code === 'LIMIT_UNEXPECTED_FILE' || err?.code === 'LIMIT_FILE_COUNT') {
        return next(
          new AppError({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: 'Upload exactly one image file using the "file" form field.',
            failedStage: 'validation',
          })
        );
      }
      return next(
        new AppError({
          statusCode: 400,
          code: 'UPLOAD_ERROR',
          message: err?.message || 'Invalid multipart image upload.',
          failedStage: 'validation',
        })
      );
    });
  };
}
