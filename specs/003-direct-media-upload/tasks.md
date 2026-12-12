# Tasks: Direct Media File Upload & Publishing

**Input**: Design documents from `/specs/003-direct-media-upload/`  
**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (required), [research.md](research.md), [data-model.md](data-model.md), [api-contracts.md](contracts/api-contracts.md), [quickstart.md](quickstart.md)

**Tests**: Backend and frontend automated tests (`node --test`) are included per [plan.md](plan.md) and `.specify/memory/constitution.md`.

**Organization**: Tasks are grouped into Setup, Foundational (Database, Media Storage Abstraction, Validation Core), User Story phases in priority order (`[US1]`–`[US3]`), and Polish/Documentation.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`–`[US3]`) for user-story phases only

---

## Phase 1: Setup & Environment Configuration

**Purpose**: Add non-secret media storage environment placeholders and verify private upload directory exclusions.

- [X] T001 Update `backend/.env.example` with non-secret media storage placeholders matching [data-model.md](data-model.md) (`MediaStorageConfiguration.mediaStorageProvider`, `MediaStorageConfiguration.mediaMaxSizeMb`, `MediaStorageConfiguration.mediaLocalDir`, `MediaStorageConfiguration.mediaPublicBaseUrl`, `MediaStorageConfiguration.mediaTempTtlHours`) plus `S3_*` and `CLOUDINARY_*` placeholders
- [X] T002 [P] Verify `.gitignore` excludes `backend/uploads/` and `uploads/` so local uploaded media files cannot enter Git

---

## Phase 2: Foundational (Database, Media Storage Abstraction & Validation Core)

**Purpose**: Core SQLite `uploaded_media` schema, 4-layer file validation, provider-based media storage abstraction (`local`, `s3`, `cloudinary`), cleanup lifecycle, and secret redaction required before upload/publish stories.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T003 Extend `backend/src/config/env.js` to parse and validate [data-model.md](data-model.md) (`MediaStorageConfiguration.mediaStorageProvider`, `MediaStorageConfiguration.mediaMaxSizeMb`, `MediaStorageConfiguration.mediaLocalDir`, `MediaStorageConfiguration.mediaPublicBaseUrl`, `MediaStorageConfiguration.mediaTempTtlHours`) plus S3 and Cloudinary config fields
- [X] T004 Add additive idempotent SQLite migrations (`uploaded_media` table and nullable `publishing_history.media_id` column) in `backend/src/db/database.js`
- [X] T005 [P] Implement `backend/src/db/mediaRepo.js` for `UploadedMedia` CRUD, status updates, and stale temporary-upload TTL queries per [data-model.md](data-model.md) (`UploadedMedia.id`, `UploadedMedia.workspaceId`, `UploadedMedia.storageProvider`, `UploadedMedia.storageKey`, `UploadedMedia.storedFilename`, `UploadedMedia.originalFilename`, `UploadedMedia.mimeType`, `UploadedMedia.byteSize`, `UploadedMedia.previewUrl`, `UploadedMedia.publicUrl`, `UploadedMedia.isPublicHttps`, `UploadedMedia.status`, `UploadedMedia.createdAt`, `UploadedMedia.updatedAt`)
- [X] T006 [P] Update `backend/src/db/historyRepo.js` to persist and return optional `mediaId` per [data-model.md](data-model.md) (`PublishingHistoryRecord.mediaId`)
- [X] T007 [P] Implement 4-layer image validator (size limit, `.jpg/.jpeg/.png` extension, MIME type, JPEG/PNG binary magic-byte signature) and safe filename sanitizer in `backend/src/utils/mediaValidation.js`
- [X] T008 [P] Extend `backend/src/utils/redactor.js` to scrub S3/Cloudinary credentials and local filesystem paths (`mediaLocalDir`) from errors and logs
- [X] T009 [P] Implement private local filesystem storage provider in `backend/src/storage/localStorageProvider.js` (UUID-only filenames, path-traversal prevention, optional non-localhost HTTPS `MEDIA_PUBLIC_BASE_URL` check) per [api-contracts.md](contracts/api-contracts.md)
- [X] T010 [P] Implement AWS S3 / S3-compatible HTTPS storage provider in `backend/src/storage/s3StorageProvider.js` using native `fetch` and `node:crypto` SigV4 signing per [api-contracts.md](contracts/api-contracts.md)
- [X] T011 [P] Implement Cloudinary signed HTTPS storage provider in `backend/src/storage/cloudinaryStorageProvider.js` using native `fetch` and `node:crypto` per [api-contracts.md](contracts/api-contracts.md)
- [X] T012 Implement `backend/src/storage/storageRegistry.js` and `backend/src/services/mediaService.js` (upload orchestration, controlled read, immediate cleanup on failed/removed uploads, retention transition on publish, abandoned TTL sweep) per [data-model.md](data-model.md) (`UploadedMedia.status`)

**Checkpoint**: Foundation ready — storage providers, 4-layer file validation, SQLite metadata, and cleanup lifecycle are operational.

---

## Phase 3: User Story 1 - Upload Image File Directly in Post Composer (Priority: P1) 🎯 MVP Slice 1

**Goal**: Provide authenticated multipart upload, preview, removal/replacement, and drag-and-drop / file-picker UI with real upload progress and clear validation errors.

**Independent Test**: Authenticate, upload valid JPEG/PNG and invalid/oversized files via `POST /api/media/upload` and the `MediaDropzone` UI, verify preview renders via `GET /api/media/:id/content`, verify Remove/Replace triggers `DELETE /api/media/:id` cleanup, and verify frontend selection/preview/removal/error tests pass.

- [X] T013 [P] [US1] Extend `backend/src/middleware/uploadMiddleware.js` with configurable max-size multipart parsing (`createMediaUploadMiddleware`) for `POST /api/media/upload`
- [X] T014 [US1] Implement `backend/src/controllers/mediaController.js` and `backend/src/routes/mediaRoutes.js` (`GET /api/media/config`, `POST /api/media/upload`, `GET /api/media/:id/content`, `DELETE /api/media/:id` behind `requireAdminAuth` and `csrfGuard`), and mount `/api/media` + startup stale-temp sweep in `backend/src/app.js` per [api-contracts.md](contracts/api-contracts.md)
- [X] T015 [P] [US1] Extend `frontend/src/services/apiClient.js` with `getMediaConfig`, `uploadMedia` (using `XMLHttpRequest` for real upload progress events + `withCredentials` + `X-Requested-With`), and `deleteMedia`
- [X] T016 [P] [US1] Update `frontend/src/utils/validators.js` with configurable client-side JPEG/JPG/PNG format and size checks alongside secondary Manual URL mode validation
- [X] T017 [P] [US1] Create `frontend/src/components/MediaDropzone.jsx` supporting drag-and-drop, file picker, single-file enforcement, progress bar, preview thumbnail, Remove/Replace controls, and clear error banners
- [X] T018 [P] [US1] Update `frontend/src/components/ImagePreviewPanel.jsx` to render uploaded media preview (`previewUrl` or local fallback), URL preview, and Facebook text-only preview
- [X] T019 [P] [US1] Update `frontend/tests/validators.test.js` and create `frontend/tests/mediaUploadUi.test.js` covering valid file selection, invalid type/oversize rejection, preview URL resolution, removal/replacement cleanup, and upload error handling

**Checkpoint**: User Story 1 complete — direct file upload, progress, preview, removal/replacement, and frontend tests work independently.

---

## Phase 4: User Story 2 - Publish Uploaded Media to Instagram Professional & Facebook Pages (Priority: P1) 🎯 MVP Slice 2

**Goal**: Integrate uploaded `mediaId` into the Create Post composer (defaulting to Upload Image, keeping Manual Image URL behind a secondary toggle) and multi-platform publishing while blocking Live Instagram uploads without public HTTPS storage and preserving Mock Mode and Facebook Page compatibility.

**Independent Test**: Upload a JPEG/PNG file and publish via `POST /api/posts/publish` (`mediaId`) in Mock Mode for both Instagram Professional and Facebook Pages; verify Live Instagram blocks non-public local storage with `400 PUBLIC_HTTPS_STORAGE_REQUIRED` while mocked S3/Cloudinary HTTPS URL succeeds; verify Facebook Page publishes uploaded local binary in Live Mode; verify `PublishingHistoryRecord.mediaId` and `UploadedMedia.status = 'published'` update.

- [X] T020 [P] [US2] Update `backend/src/providers/instagramProvider.js` to accept resolved `UploadedMedia` (`publicUrl`), enforce `400 PUBLIC_HTTPS_STORAGE_REQUIRED` upfront in Live Mode when `isPublicHttps === false`, and support Mock Mode simulation with uploaded media
- [X] T021 [P] [US2] Update `backend/src/providers/facebookPageProvider.js` to publish resolved `UploadedMedia` via `publicUrl` (when `isPublicHttps === true`) or multipart `source` buffer read from `storageProvider.readBuffer()`, preserving text-only, URL, and Mock Mode
- [X] T022 [US2] Update `backend/src/services/publishService.js` to resolve `mediaId` (validating workspace ownership and non-deleted status), mark `UploadedMedia.status = 'published'` on success, link `PublishingHistoryRecord.mediaId`, and preserve `imageUrl`/`imageFile`/`caption` rules per [data-model.md](data-model.md) (`PostSubmission.accountId`, `PostSubmission.mediaId`, `PostSubmission.imageUrl`, `PostSubmission.imageFile`, `PostSubmission.caption`, `PublishingHistoryRecord.mediaId`)
- [X] T023 [US2] Update `backend/src/middleware/validatePublishInput.js` and `backend/src/controllers/postController.js` to accept `mediaId` (mutually exclusive with `imageUrl`/`imageFile`) on `POST /api/posts/publish`
- [X] T024 [US2] Update `frontend/src/components/PostComposerCard.jsx` and `frontend/src/pages/CreatePostPage.jsx` to default to Direct File Upload (`MediaDropzone`), preserve Facebook Page Text Only mode, move Manual Image URL behind a secondary toggle, fetch `GET /api/media/config`, and warn/disable Live Instagram upload publishing when `isPublicHttpsConfigured === false`

**Checkpoint**: User Stories 1 and 2 complete — full upload-to-publish flow works across Mock Mode, Facebook Pages, and HTTPS-backed Live Instagram.

---

## Phase 5: User Story 3 - Enforce Upload Security & Comprehensive Automated Testing (Priority: P2)

**Goal**: Verify upload security invariants, storage error recovery, temporary file cleanup, and full V1/V2 backward compatibility through comprehensive automated tests.

**Independent Test**: Run `cd backend; npm test` and verify all security, validation, storage failure, cleanup, Mock Mode, Live Instagram HTTPS-guard, and V1/V2 regression assertions pass cleanly.

- [X] T025 [P] [US3] Add `backend/tests/mediaUpload.test.js` Part 1 covering valid JPEG/PNG upload, invalid extension/MIME spoofing (magic-byte mismatch), oversized file rejection, path-traversal filename neutralization, unauthenticated upload (`401`), CSRF rejection (`403`), and zero filesystem path exposure (depends on `T014`)
- [X] T026 [P] [US3] Add `backend/tests/mediaUpload.test.js` Part 2 covering storage provider failure cleanup, `DELETE /api/media/:id` removal/replacement cleanup, published-media delete protection (`400`), and abandoned temporary-upload TTL sweep (depends on `T012`, `T014`)
- [X] T027 [US3] Add `backend/tests/mediaUpload.test.js` Part 3 covering Mock Mode upload + publish (Instagram & Facebook Page), Live Instagram blocked without public HTTPS storage (`400 PUBLIC_HTTPS_STORAGE_REQUIRED`), Live Instagram succeeding with mocked S3/Cloudinary HTTPS URL, and Live Facebook Page publishing binary from local storage (depends on `T022`, `T023`)
- [X] T028 [US3] Verify all existing V1/V2 backend tests (`cryptoAndAuth.test.js`, `providers.test.js`, `history.test.js`, `publish.test.js`, `validators.test.js`, `resetPassword.test.js`) continue passing unchanged or cleanly aligned

**Checkpoint**: All user stories (`US1`–`US3`) and security/regression gates verified.

---

## Phase 6: Documentation, Responsive Audit & Final Validation

**Purpose**: Document upload APIs, storage setup, and Meta public-URL requirements; verify responsive UI and full test/build gates.

- [X] T029 [P] Update `docs/multi-platform-architecture.md` with upload API contracts, supported JPEG/JPG/PNG formats & size limits, local storage setup, production S3/Cloudinary HTTPS setup, and why Instagram requires publicly accessible HTTPS media URLs
- [X] T030 [P] Update `README.md` with `MEDIA_STORAGE_PROVIDER` local dev & production HTTPS configuration instructions while preserving `docs/instagram-api-tester/SRS.md` untouched
- [X] T031 [P] Audit responsive layout, drag-and-drop accessibility, upload progress, and error states in `frontend/src/components/MediaDropzone.jsx` and `frontend/src/components/PostComposerCard.jsx` without modifying unrelated dashboard pages
- [X] T032 Run full backend test suite (`cd backend; npm test`), frontend tests & production build (`cd frontend; node --test tests/*.test.js; npm run build`), Git ignore / secret checks, and Mock Mode walkthrough from `specs/003-direct-media-upload/quickstart.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: Starts immediately (`T001`, `T002`).
- **Phase 2 (Foundational)**: Depends on Phase 1 (`T001`–`T002`) — **BLOCKS** all user stories (`US1`–`US3`).
- **Phase 3 (US1, P1 — Upload, Preview & Removal)**: Depends on Phase 2 (`T003`–`T012`).
- **Phase 4 (US2, P1 — Composer & Publishing Integration)**: Depends on Phase 2 (`T006`, `T012`) and Phase 3 (`T014`–`T018`).
- **Phase 5 (US3, P2 — Security & Automated Testing)**: Depends on Phase 3 (`T014`) and Phase 4 (`T020`–`T023`).
- **Phase 6 (Polish & Docs)**: Depends on completion of Phases 3–5.

### Parallel Opportunities

- **Phase 2**: `T005`, `T006`, `T007`, `T008`, `T009`, `T010`, `T011` touch separate files and run in parallel once `T003`–`T004` complete.
- **Phase 3 (US1)**: `T013`, `T015`, `T016`, `T017`, `T018` run in parallel before `T014` and `T019`.
- **Phase 4 (US2)**: `T020` and `T021` run in parallel before `T022`, `T023`, `T024`.
- **Phase 6**: `T029`, `T030`, `T031` run in parallel before `T032`.

---

## Implementation Strategy

### Incremental Delivery Order

1. **Foundation (`T001`–`T012`)**: Environment config, SQLite `uploaded_media` table, 4-layer magic-byte validator, and `local` / `s3` / `cloudinary` storage providers.
2. **MVP Slice 1 (`T013`–`T019`, US1)**: `/api/media/*` endpoints + `MediaDropzone.jsx` upload/progress/preview/remove UI + frontend tests.
3. **MVP Slice 2 (`T020`–`T024`, US2)**: Composer upload-first UX + secondary URL toggle + Instagram Live HTTPS guard + Facebook Page upload publishing + Mock Mode.
4. **Verification & Docs (`T025`–`T032`, US3 & Polish)**: Comprehensive backend upload/security/regression tests, architecture/README documentation, and quickstart validation.
