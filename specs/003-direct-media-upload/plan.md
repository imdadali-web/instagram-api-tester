# Implementation Plan: Direct Media File Upload & Publishing

**Branch**: `003-direct-media-upload` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-direct-media-upload/spec.md`

## Summary

Extend the existing **Social Studio** (`002-multi-platform-social-management`) React + Express + SQLite application with **Direct Media File Upload & Publishing**. Users can select or drag-and-drop JPEG/JPG/PNG images directly in the **Create Post** composer (with upload progress, preview, Remove/Replace controls, and Manual Image URL preserved behind a secondary toggle). On the backend, an authenticated multipart upload API (`POST /api/media/upload`) validates MIME type, extension, magic-byte file signature, and configurable file size, saves media under unique server-generated filenames behind a `MediaStorageProvider` abstraction (`local`, `s3`, `cloudinary`), blocks Live Instagram publishing upfront unless public HTTPS media storage is configured, supports binary buffer uploads for Facebook Pages, retains published media while cleaning up failed/removed/abandoned temporary uploads, and preserves all existing OAuth, Connected Accounts, Mock Mode, and Publishing History workflows.

## Technical Context

**Language/Version**: JavaScript (ES Modules), Node.js `v22.19.0`, React `^19.3.1`  
**Primary Dependencies**:
- **Backend (Existing)**: `express ^5.3.0`, `better-sqlite3 ^13.2.0`, `cookie-parser ^1.4.7`, `cors ^2.8.6`, `dotenv ^18.0.10`, `multer ^2.5.0` (used for memory-buffered multipart uploads; zero new npm packages needed — S3 SigV4 & Cloudinary REST signing use native `node:crypto` + `fetch`)
- **Frontend (Existing)**: `react ^19.3.1`, `react-dom ^19.3.1`, `react-router-dom ^7.18.7`, `vite ^8.4.2`, `@vitejs/plugin-react ^6.3.1`, `tailwindcss ^4.3.5`, `@tailwindcss/vite ^4.3.5` (`XMLHttpRequest` used in `apiClient.js` for real upload progress events)  
**Storage**:
- SQLite `uploaded_media` table + `publishing_history.media_id` nullable FK in `backend/src/db/database.js`
- Configurable `MediaStorageProvider`: `local` (`backend/uploads/media/`, private, gitignored) for dev/Mock Mode; `s3` / `cloudinary` HTTPS adapters for production public Meta publishing  
**Testing**:
- Backend: Node.js built-in test runner (`node --test tests/*.test.js`) covering `mediaUpload.test.js` + all existing `001`/`002` suites
- Frontend: `node --test tests/validators.test.js` + UI state/upload tests (selection, preview, removal, upload errors) + `vite build`  
**Target Platform**: Modern web browsers + Node.js Express server  
**Project Type**: Web application (`frontend/` + `backend/`)  
**Performance Goals**: Upload + preview rendering within `3s` for standard demo images (`<5 MB`) locally (`SC-001`); immediate client & server validation rejection  
**Constraints**: Admin-authenticated & CSRF-protected upload/preview/delete endpoints; zero private filesystem paths or storage secrets exposed; block Live Instagram upload publishing when `isPublicHttps === false`; no redesign of unrelated dashboard pages  
**Scale/Scope**: Single shared agency workspace extending the existing V2 composer and publishing pipeline

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / Standard | Pre-Research | Post-Design | Notes |
| :--- | :--- | :--- | :--- |
| **1. Simplicity First** | PASS | PASS | Reuses `multer ^2.5.0`, `node:crypto`, native `fetch`, and SQLite with zero new external dependencies or cloud SDK bloat. |
| **2. Security by Design** | PASS | PASS | Enforces `requireAdminAuth` + `csrfGuard` on `/api/media/*`, 4-layer server file validation (size, ext, MIME, magic bytes), UUID-only storage filenames, path-traversal prevention, authenticated preview endpoint, and redaction of storage secrets/paths. |
| **3. API Contract Compliance** | PASS | PASS | Never sends `localhost` URLs to Instagram; blocks Live Instagram uploads upfront unless public HTTPS URL is available; sends multipart binary directly for Facebook Pages when local storage is active. |
| **4. Reliability and Error Handling** | PASS | PASS | Cleans up failed, replaced, removed, and TTL-expired temporary files safely; retains published media; preserves explicit Mock Mode labels. |
| **5. Testability and Maintainability** | PASS | PASS | Clean `backend/src/storage/` provider interface (`local`, `s3`, `cloudinary`) + `mediaRepo.js` + `mediaService.js` + `MediaDropzone.jsx`; all existing 17 backend + 2 frontend tests preserved. |
| **Scope Control & Governance** | PASS | PASS | Directly enhances existing V2 post composition & publishing within [constitution.md](../../.specify/memory/constitution.md) v2.0.0; adds zero out-of-scope features. |

## Project Structure

### Documentation (this feature)

```text
specs/003-direct-media-upload/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 storage, validation & lifecycle decisions
├── data-model.md        # Phase 1 uploaded_media schema & state transitions
├── quickstart.md        # Phase 1 validation & walkthrough guide
├── contracts/
│   └── api-contracts.md # Phase 1 upload APIs, MediaStorageProvider & cloud config
├── checklists/
│   └── requirements.md  # Spec quality checklist (16/16 passing)
└── spec.md              # Feature specification
```

### Source Code (Incremental Additions & Updates to Existing Repo)

```text
backend/
├── uploads/media/                    # Private local dev storage (gitignored via existing uploads/)
├── src/
│   ├── config/
│   │   └── env.js                    # Extended: MEDIA_STORAGE_PROVIDER, MEDIA_MAX_SIZE_MB, MEDIA_LOCAL_DIR, MEDIA_PUBLIC_BASE_URL, MEDIA_TEMP_TTL_HOURS, S3_*, CLOUDINARY_*
│   ├── db/
│   │   ├── database.js               # Additive migration: uploaded_media table + nullable publishing_history.media_id
│   │   ├── mediaRepo.js              # CRUD + TTL query for uploaded_media
│   │   └── historyRepo.js            # Extended to store/return optional mediaId
│   ├── storage/
│   │   ├── storageRegistry.js        # Resolves active MediaStorageProvider (local | s3 | cloudinary)
│   │   ├── localStorageProvider.js   # Private local disk provider + optional non-localhost HTTPS base URL check
│   │   ├── s3StorageProvider.js      # AWS S3 / S3-compatible SigV4 HTTPS storage adapter (fetch + node:crypto)
│   │   └── cloudinaryStorageProvider.js # Cloudinary signed HTTPS upload/delete adapter (fetch + node:crypto)
│   ├── services/
│   │   ├── mediaService.js           # Upload orchestration, cleanup on remove/TTL, retention transition on publish
│   │   └── publishService.js         # Extended: resolves mediaId, enforces Live IG public HTTPS guard, passes URL or buffer
│   ├── providers/
│   │   ├── instagramProvider.js      # Preserved V1/V2 2-stage flow; rejects non-HTTPS mediaId in Live mode
│   │   └── facebookPageProvider.js   # Preserved text/URL/upload; supports mediaId (publicUrl or local buffer)
│   ├── middleware/
│   │   └── uploadMiddleware.js       # Extended with configurable max size + strict JPEG/PNG upload middleware for /api/media/upload
│   ├── controllers/
│   │   ├── mediaController.js        # GET /config, POST /upload, GET /:id/content, DELETE /:id
│   │   └── postController.js         # Extended to pass mediaId alongside imageUrl/caption/imageFile
│   ├── routes/
│   │   └── mediaRoutes.js            # Protected /api/media routes
│   ├── utils/
│   │   ├── mediaValidation.js        # 4-layer validator: size, extension, MIME, JPEG/PNG magic-byte signature
│   │   └── redactor.js               # Extended with S3/Cloudinary secret keys & local path scrubbing
│   └── app.js                        # Mounts /api/media & schedules startup stale-temp cleanup
├── tests/
│   └── mediaUpload.test.js           # Upload validation, security, cleanup, storage providers, live IG guard & Mock E2E
└── .env.example                      # Updated with non-secret MEDIA_*, S3_*, CLOUDINARY_* placeholders

frontend/
├── src/
│   ├── components/
│   │   ├── MediaDropzone.jsx         # Drag-and-drop + file picker, upload progress bar, preview, Remove/Replace & errors
│   │   ├── PostComposerCard.jsx      # Updated: defaults to Upload Image (plus Text Only for FB); secondary toggle for Manual Image URL
│   │   └── ImagePreviewPanel.jsx     # Updated: displays uploaded media previewUrl / local preview + URL + text preview
│   ├── pages/
│   │   └── CreatePostPage.jsx        # Fetches GET /api/media/config & passes storage readiness to composer
│   ├── services/
│   │   └── apiClient.js              # Extended: uploadMedia (XHR progress), deleteMedia, getMediaConfig, mediaId on publishPost
│   └── utils/
│       └── validators.js             # Updated: JPEG/PNG file validation, configurable max size, secondary URL mode
└── tests/
    ├── validators.test.js            # Preserved + extended for media upload validation rules
    └── mediaUploadUi.test.js         # Tests selection/validation state, upload error handling, removal state & mock publish flow

docs/
├── multi-platform-architecture.md    # Updated: upload API contracts, formats/limits, local vs HTTPS storage & why IG needs public URLs
└── README.md                         # Updated: MEDIA_STORAGE_PROVIDER setup & production HTTPS storage notes
```

## Dependencies, Migration Risks & External Configuration

1. **Dependencies**: Zero new npm packages required—existing `multer ^2.5.0`, `better-sqlite3 ^13.2.0`, `node:crypto`, and native `fetch` handle multipart buffering, magic-byte inspection, SQLite metadata, and S3/Cloudinary REST signing.
2. **Database Migration Risk**: Existing `backend/data/social_manager.db` files created under `002` lack `uploaded_media` and `publishing_history.media_id`. `database.js` MUST run an idempotent `CREATE TABLE IF NOT EXISTS uploaded_media` plus a safe `PRAGMA table_info(publishing_history)` check before `ALTER TABLE publishing_history ADD COLUMN media_id TEXT` so existing local databases upgrade cleanly with zero data loss.
3. **External Configuration Requirements**:
   - **Local / Mock Mode**: Works immediately with `MEDIA_STORAGE_PROVIDER=local` (default).
   - **Production Live Instagram Publishing**: Requires configuring `MEDIA_STORAGE_PROVIDER=s3` (with `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL=https://...`) or `MEDIA_STORAGE_PROVIDER=cloudinary` (with `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`), or an external HTTPS `MEDIA_PUBLIC_BASE_URL` pointing to storage reachable by Meta's crawlers. Until configured and tested, production Live Instagram publishing of uploaded files is blocked safely by design.

## Complexity Tracking

> No Constitution Check violations exist; no complexity exceptions are required.
