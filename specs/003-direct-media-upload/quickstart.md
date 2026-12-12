# Quickstart & Validation Guide: Direct Media File Upload & Publishing

**Feature**: `003-direct-media-upload`  
**Date**: 2026-12-09  
**References**: [spec.md](spec.md), [data-model.md](data-model.md), [api-contracts.md](contracts/api-contracts.md)

---

## 1. Prerequisites & Configuration

- Existing `002-multi-platform-social-management` setup running (`backend/.env` configured with admin credentials, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`).
- Media upload environment variables in `backend/.env` (from updated `backend/.env.example`):
  - **Local Dev / Mock Mode**: `PUBLISH_MODE=mock`, `MEDIA_STORAGE_PROVIDER=local`, `MEDIA_MAX_SIZE_MB=8`, `MEDIA_LOCAL_DIR=./uploads/media`, `MEDIA_TEMP_TTL_HOURS=24`.
  - **Production Live Instagram Mode**: Set `MEDIA_STORAGE_PROVIDER=s3` (or `cloudinary`) with corresponding HTTPS credentials (`S3_*` or `CLOUDINARY_*`) so uploaded images receive publicly reachable `https://` URLs.

---

## 2. Automated Verification Commands

1. **Backend suite** (`cd backend; npm test`):
   - `mediaUpload.test.js`: Valid JPEG/PNG upload, progress/metadata response, magic-byte spoofing rejection (`400`), oversized file rejection (`400`), path-traversal filename neutralization, unauthenticated upload rejection (`401`), storage failure cleanup, temporary upload removal (`DELETE /api/media/:id`), publishing retention (`status = 'published'`), live Instagram non-HTTPS block (`400 PUBLIC_HTTPS_STORAGE_REQUIRED`), live Instagram with mocked S3/Cloudinary HTTPS URL, Facebook Page binary buffer publish from local storage, and Mock Mode end-to-end upload + publish.
   - All existing `001`/`002` suites (`cryptoAndAuth.test.js`, `providers.test.js`, `history.test.js`, `publish.test.js`, `validators.test.js`, `resetPassword.test.js`) continue to pass.
2. **Frontend checks** (`cd frontend; node --test tests/validators.test.js; npm run build`):
   - Client upload validation tests (file format, size limit, secondary manual URL toggle, Facebook text-only mode).
   - Component/UI unit tests for `MediaDropzone` / composer selection, preview, removal, and upload error handling.
   - Clean Vite production build (`npm run build`).

---

## 3. Manual Walkthrough (Mock Mode)

1. Start backend (`PUBLISH_MODE=mock`, `MEDIA_STORAGE_PROVIDER=local`) and frontend (`npm run dev`).
2. Sign in and ensure at least one mock Instagram Professional account and one mock Facebook Page are connected.
3. Open **Create Post**:
   - Confirm **Upload Image** is the default mode (with **Use external image URL instead** secondary toggle).
   - Drag and drop (or pick) a valid `.jpg` or `.png` file → confirm progress bar completes, preview renders from `/api/media/:id/content`, and **Remove** / **Replace** controls work.
   - Drop an invalid file (e.g., `.txt` or oversized image) → confirm clear validation error displays.
4. Publish the uploaded image to both the mock Instagram account and mock Facebook Page; verify Mock Mode banners, returned mock IDs, and **Publishing History** records.
5. Switch server temporarily to `PUBLISH_MODE=live` with `MEDIA_STORAGE_PROVIDER=local` (no public HTTPS URL) and confirm live Instagram publishing of a local upload is blocked upfront with `PUBLIC_HTTPS_STORAGE_REQUIRED` rather than sending `localhost` to Meta.
