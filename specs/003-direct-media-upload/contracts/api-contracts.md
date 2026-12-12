# API Contracts: Direct Media File Upload & Publishing

**Feature**: `003-direct-media-upload`  
**Date**: 2026-12-09  
**References**: [spec.md](../spec.md), [data-model.md](../data-model.md), [research.md](../research.md)

---

## 1. Security & Envelope Invariants

- All `/api/media/*` and `/api/posts/publish` routes require valid `requireAdminAuth` session cookie (`401 UNAUTHENTICATED`).
- All `POST` and `DELETE` routes enforce `csrfGuard` (`Origin` + `X-Requested-With: XMLHttpRequest`).
- API responses **never** include `storageKey`, local filesystem paths (`mediaLocalDir`), S3/Cloudinary API keys/secrets, or social access tokens.

---

## 2. Media Upload & Management Endpoints (`/api/media/*`)

### 2.1 `GET /api/media/config` *(Auth required)*
- **Purpose**: Exposes safe client upload constraints and storage readiness so the UI can warn before Live Instagram publishing if public HTTPS storage is absent.
- **Response (`200 OK`)**:
  - `data`: `{ maxSizeMb: number, maxSizeBytes: number, allowedFormats: ["image/jpeg", "image/png"], storageProvider: "local" | "s3" | "cloudinary", isPublicHttpsConfigured: boolean }`

### 2.2 `POST /api/media/upload` *(Auth required + CSRF)*
- **Request**: `multipart/form-data` with single file field `file` (`JPEG`, `JPG`, or `PNG`, `<= MEDIA_MAX_SIZE_MB`).
- **Validation Pipeline**:
  1. Presence check (`400 VALIDATION_ERROR` if missing).
  2. Size check (`400 FILE_TOO_LARGE` if `> maxSizeBytes`).
  3. Extension check (`.jpg`, `.jpeg`, `.png`).
  4. MIME type check (`image/jpeg`, `image/jpg`, `image/png`).
  5. Binary magic-byte signature verification (`FF D8 FF` or `89 50 4E 47 0D 0A 1A 0A`).
- **Storage & Persistence**:
  - Generates unique `<uuid>.<ext>` filename (ignores user filename for storage).
  - Calls `storageProvider.save(...)`; on storage error, invokes cleanup and returns `502`/`500 STORAGE_ERROR`.
  - Inserts `UploadedMedia` row (`status: 'temporary'`).
- **Response (`201 Created`)**:
  - `data.media`: `{ id, originalFilename, mimeType, byteSize, previewUrl, publicUrl, isPublicHttps, status, createdAt }` (strictly omitting `storageKey` and filesystem paths).

### 2.3 `GET /api/media/:id/content` *(Auth required)*
- **Purpose**: Controlled authenticated endpoint serving locally stored preview images for the composer and history views (`Cache-Control: private, max-age=300`, `X-Content-Type-Options: nosniff`).
- **Security**: Looks up `id` + `workspaceId` in `uploaded_media` (`status !== 'deleted'`) and reads strictly via `storageProvider.readBuffer({ storageKey })`—zero user-controlled path segments. Returns `404 MEDIA_NOT_FOUND` if missing or deleted.

### 2.4 `DELETE /api/media/:id` *(Auth required + CSRF)*
- **Purpose**: Immediately deletes an unused/replaced temporary upload when the user clicks Remove or Replace (`Q3 → A`).
- **Behavior**:
  - Verifies `UploadedMedia` exists in workspace.
  - Rejects (`400 MEDIA_ALREADY_PUBLISHED`) if `status === 'published'`.
  - Calls `storageProvider.delete({ storageKey })`, updates `status = 'deleted'`, returns `200 OK` `{ deleted: true, id }`.

---

## 3. Extended Publishing Endpoint (`POST /api/posts/publish`)

- **Request**: Supports `application/json`:
  - Uploaded media: `{ accountId, mediaId, caption }`
  - Secondary manual URL toggle: `{ accountId, imageUrl, caption }`
  - Facebook Page text-only: `{ accountId, caption }`
  - Legacy multipart `imageFile` remains supported for backward compatibility.
- **Validation & Guard Rules**:
  - Cannot supply more than one of `mediaId`, `imageUrl`, `imageFile` (`400 VALIDATION_ERROR`).
  - When `mediaId` is provided:
    - Verifies record exists in `uploaded_media`, belongs to workspace, and `status !== 'deleted'` (`404 MEDIA_NOT_FOUND` otherwise).
    - **Instagram Provider (`instagram`)**:
      - In `live` mode: requires `media.isPublicHttps === true` and non-localhost `https://` `publicUrl`. Otherwise immediately returns **`400 PUBLIC_HTTPS_STORAGE_REQUIRED`** before calling Meta (`Q1 → A`).
      - In `mock` mode: succeeds with simulated container/media IDs (`isMock: true`).
    - **Facebook Page Provider (`facebook_page`)**:
      - In `live` mode: if `media.isPublicHttps`, posts `url = media.publicUrl` to `/{page_id}/photos`; otherwise reads binary buffer via `storageProvider.readBuffer()` and posts multipart `source` to `/{page_id}/photos`.
      - In `mock` mode: succeeds with simulated post ID (`isMock: true`).
  - On publish success (`status === 'success'`), marks `uploaded_media.status = 'published'` and links `publishing_history.media_id = mediaId`.

---

## 4. `MediaStorageProvider` Interface & Cloud Configuration

```text
MediaStorageProvider:
  metadata: { id, displayName, isPublicHttps }
  save({ mediaId, storedFilename, buffer, mimeType }) -> { storageKey, publicUrl, isPublicHttps }
  readBuffer({ storageKey }) -> Buffer
  delete({ storageKey }) -> void
```

### Production Storage Configuration Requirements
- **Local Dev (`MEDIA_STORAGE_PROVIDER=local`)**: Uses `MEDIA_LOCAL_DIR` (`./uploads/media`). `isPublicHttps` is `false` unless `MEDIA_PUBLIC_BASE_URL` is set to a valid non-localhost `https://` origin.
- **AWS S3 / S3-Compatible (`MEDIA_STORAGE_PROVIDER=s3`)**: Requires `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` (`https://...`), optional `S3_ENDPOINT` (for R2/MinIO). Uses AWS SigV4 signed `PUT`/`GET`/`DELETE` over HTTPS.
- **Cloudinary (`MEDIA_STORAGE_PROVIDER=cloudinary`)**: Requires `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, optional `CLOUDINARY_FOLDER`. Uses SHA-1 signed HTTPS upload/destroy REST endpoints returning `secure_url` (`https://...`).
