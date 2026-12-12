# Technical Research: Direct Media File Upload & Publishing

**Feature**: `003-direct-media-upload`  
**Date**: 2026-12-09  
**Inputs**: [spec.md](spec.md), [constitution.md](../../.specify/memory/constitution.md), existing `backend/` and `frontend/` architecture

---

## 1. Existing Architecture Reuse & Compatibility

- **Decision**: Build directly on the existing `002-multi-platform-social-management` BFF architecture (`requireAdminAuth`, `csrfGuard`, SQLite via `better-sqlite3`, `providerRegistry`, `publishService`, `historyRepo`, and `PostComposerCard.jsx`) without altering `OverviewPage`, `ConnectedAccountsPage`, `PublishingHistoryPage`, `DashboardLayout`, or `LoginPage`.
- **Rationale**: Preserves OAuth, encrypted credentials, single-admin auth, Mock Mode, Publishing History, and all 17 existing automated tests while scoping changes cleanly to media storage, upload APIs, provider media resolution, and composer upload UX.
- **Alternatives Considered**:
  - *Rewriting `POST /api/posts/publish` as upload-only*: Rejected to preserve backward compatibility with V1/V2 URL-based publishing, optional manual URL toggle (`Q2 → A`), and existing regression tests.

---

## 2. Provider-Based Media Storage Architecture

- **Decision**: Introduce `backend/src/storage/` with a `MediaStorageRegistry` and uniform `MediaStorageProvider` contract (`metadata`, `save`, `readBuffer`, `delete`) supporting:
  1. **`local` (`localStorageProvider.js`)**: Default for local development and Mock Mode. Writes files into a private gitignored directory (`MEDIA_LOCAL_DIR`, e.g., `backend/uploads/media/`) using server-generated `<uuid>.<ext>` names. Serves controlled browser previews via an authenticated endpoint (`GET /api/media/:id/content`), and supports `isPublicHttps = true` **only** if an explicit non-localhost `https://` `MEDIA_PUBLIC_BASE_URL` is configured (never assuming `localhost` is reachable by Meta).
  2. **Production Cloud Providers (`s3StorageProvider.js` & `cloudinaryStorageProvider.js`)**: Built using Node.js native `fetch` + `node:crypto` signing (AWS SigV4 / Cloudinary signed upload API) behind the exact same `MediaStorageProvider` contract—returning verified `https://` public URLs with zero heavy third-party cloud SDK bloat.
- **Rationale**: Keeps local dev zero-dependency and offline-friendly, decouples storage from publishing, and guarantees Meta Instagram Live Mode receives genuine public HTTPS URLs (`FR-006`, `FR-007`).
- **Alternatives Considered**:
  - *Exposing `express.static('/uploads')` publicly*: Rejected because `localhost` URLs fail Meta publishing, and unauthenticated static directories risk unauthorized arbitrary file access (`FR-003`, `FR-005`).
  - *Pulling full AWS/Cloudinary SDKs upfront*: Deferred as unnecessary dependency weight when signed REST uploads via `fetch` + `node:crypto` fulfill the interface cleanly.

---

## 3. Server-Side Multipart Upload & 4-Layer File Validation

- **Decision**: Add a dedicated upload endpoint `POST /api/media/upload` using `multer.memoryStorage()` behind `requireAdminAuth` → `csrfGuard` → `uploadMiddleware` → `mediaValidation`. Enforce four server-side checks on every uploaded buffer:
  1. **File size**: `<= MEDIA_MAX_SIZE_MB` (default `8` MB, matching Meta's standard 8 MB Instagram JPEG limit).
  2. **File extension**: `.jpg`, `.jpeg`, or `.png` (case-insensitive).
  3. **MIME type**: `image/jpeg`, `image/jpg`, or `image/png`.
  4. **Actual file signature (magic bytes)**: Verify leading bytes on the `Buffer` (`FF D8 FF` for JPEG/JPG; `89 50 4E 47 0D 0A 1A 0A` for PNG) before saving to any storage provider.
- **Rationale**: Prevents extension/MIME spoofing (`FR-004`), ensures user-supplied filenames never enter filesystem paths (`FR-005`), and prevents invalid files from reaching disk or cloud storage (`SC-002`).
- **Alternatives Considered**:
  - *Disk-first upload with `multer.diskStorage`*: Rejected because invalid files would touch disk before magic-byte validation, increasing cleanup risk (`FR-009`).

---

## 4. Upload Lifecycle, Retention & Cleanup (`Q3 → A`)

- **Decision**: Persist upload metadata in an `uploaded_media` SQLite table (`status`: `'temporary' | 'published' | 'deleted'`):
  - `POST /api/media/upload` writes through the active storage provider and records `status = 'temporary'`.
  - Removing or replacing an image in the composer invokes `DELETE /api/media/:id` (permitted only while `status === 'temporary'`), deleting the stored asset immediately and marking/removing the record.
  - Failed uploads clean up partial storage objects and leave zero orphaned rows.
  - Successful publishing via `POST /api/posts/publish` (`mediaId`) transitions `uploaded_media.status` to `'published'`, retaining the media for history/audit (`Q3 → A`).
  - A lightweight stale-upload cleanup sweep (e.g., on startup / configurable `MEDIA_TEMP_TTL_HOURS=24`) deletes abandoned `'temporary'` uploads older than the TTL.
- **Rationale**: Satisfies `Q3 → A`, prevents disk leaks from abandoned drafts, and protects published media references.

---

## 5. Publishing Integration & Live Instagram Guard (`Q1 → A`, `Q2 → A`)

- **Decision**:
  - Extend `POST /api/posts/publish` to accept `mediaId` (resolved from `uploaded_media`) alongside existing `imageUrl`, `caption`, and legacy `imageFile`:
    - **Instagram Provider (`instagram`)**: When `mediaId` is used in `live` mode, enforce `media.isPublicHttps === true` and `https://` non-localhost URL upfront; if false, abort immediately with `400 PUBLIC_HTTPS_STORAGE_REQUIRED` before calling Meta (`Q1 → A`). In `mock` mode, simulate container + publish cleanly.
    - **Facebook Page Provider (`facebook_page`)**: When `mediaId` is used in `live` mode, use `media.publicUrl` if `isPublicHttps`, or read the validated buffer via `storageProvider.readBuffer()` and post multipart binary directly to `/{page_id}/photos` (so Facebook Page live uploads work even with local storage!). In `mock` mode, simulate cleanly.
  - Default `PostComposerCard.jsx` to **Direct File Upload** (`MediaDropzone` with drag-and-drop, file picker, `XMLHttpRequest` progress bar, preview, Remove/Replace controls) plus `Text Only` for Facebook Pages, while placing **Manual Image URL** behind a secondary toggle (`Q2 → A`).
- **Rationale**: Matches all three clarified decisions (`Q1–Q3`), guarantees zero broken `localhost` calls to Instagram, and preserves all V1/V2 regression paths.
