# Tasks: Multi-Platform Social Media Management

**Input**: Design documents from `/specs/002-multi-platform-social-management/`  
**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (required), [research.md](research.md), [data-model.md](data-model.md), [api-contracts.md](contracts/api-contracts.md), [quickstart.md](quickstart.md)

**Tests**: Backend unit and integration tests (`node --test`) are included per [plan.md](plan.md) and `.specify/memory/constitution.md`.

**Organization**: Tasks are grouped by logical setup/foundation phases followed by user story phases (in priority order from `spec.md`) so each increment is independently testable. Tasks requiring external Meta Developer App configuration or Meta App Review are explicitly tagged `[External Meta Config Required]`.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story label (`[US1]`–`[US5]`) for user-story phases only

---

## Phase 1: Setup & Governance Gate

**Purpose**: Ratify V2 constitution amendment, harden ignore rules, install V2 dependencies, and prepare environment variable placeholders.

- [X] T001 Amend `.specify/memory/constitution.md` (pending project-team approval) to authorize V2 scope (`OAuth UI`, `multi-account management`, `Facebook Pages`, `persistent encrypted SQLite storage`, `read-only publishing history`) per [plan.md](plan.md) Complexity Tracking
- [X] T002 [P] Update `.gitignore` to exclude `backend/data/`, `*.db`, `*.sqlite*`, and temporary upload files
- [X] T003 [P] Add `better-sqlite3`, `cookie-parser`, and `multer` to `backend/package.json` and `react-router-dom` to `frontend/package.json`
- [X] T004 Update `backend/.env.example` with non-secret placeholders (`ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_PATH`, `PUBLISH_MODE`, `META_API_BASE_URL`, `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `META_OAUTH_AUTHORIZE_URL`, `META_TOKEN_EXCHANGE_URL`, `META_OAUTH_SCOPES`) **[External Meta Config Required: Meta App credentials, OAuth URLs, scopes, and redirect URIs]**

---

## Phase 2: Foundational (Database, Encryption, Admin Auth, Security & Provider Core)

**Purpose**: Core database schema, AES-256-GCM encryption, single-admin workspace authentication, CSRF protection, redaction, and provider registry required before any user story.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T005 Extend `backend/src/config/env.js` to load and validate `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `DATABASE_PATH`, `PUBLISH_MODE`, and Meta OAuth/API settings
- [X] T006 [P] Implement SQLite connection and startup schema migrations in `backend/src/db/database.js` creating `admin_sessions`, `oauth_states`, `connected_accounts`, `encrypted_credentials`, `publishing_history`, and `operation_logs`
- [X] T007 [P] Implement AES-256-GCM token encryption/decryption in `backend/src/services/cryptoService.js` per [data-model.md](data-model.md) (`EncryptedCredential.ciphertext`, `EncryptedCredential.iv`, `EncryptedCredential.authTag`, `EncryptedCredential.keyVersion`)
- [X] T008 [P] Extend `backend/src/utils/redactor.js` to accept dynamic runtime secret lists (decrypted access tokens, `TOKEN_ENCRYPTION_KEY`, `SESSION_SECRET`, `META_APP_SECRET`)
- [X] T009 Implement session and OAuth state repository in `backend/src/db/sessionRepo.js` per [data-model.md](data-model.md) (`AdminSession.id`, `AdminSession.username`, `AdminSession.workspaceId`, `AdminSession.createdAt`, `AdminSession.expiresAt`, `OAuthState.stateToken`, `OAuthState.adminSessionId`, `OAuthState.providerScope`, `OAuthState.redirectAfter`, `OAuthState.createdAt`, `OAuthState.expiresAt`, `OAuthState.consumedAt`)
- [X] T010 [P] Implement connected account and credential repository in `backend/src/db/accountRepo.js` per [data-model.md](data-model.md) (`ConnectedAccount.id`, `ConnectedAccount.workspaceId`, `ConnectedAccount.platform`, `ConnectedAccount.externalAccountId`, `ConnectedAccount.accountType`, `ConnectedAccount.displayName`, `ConnectedAccount.username`, `ConnectedAccount.status`, `ConnectedAccount.isMock`, `ConnectedAccount.grantedScopes`, `ConnectedAccount.lastError`, `ConnectedAccount.connectedAt`, `ConnectedAccount.updatedAt`, `EncryptedCredential.accountId`, `EncryptedCredential.tokenKind`, `EncryptedCredential.tokenExpiresAt`, `EncryptedCredential.updatedAt`)
- [X] T011 [P] Implement publishing history and operation log repository in `backend/src/db/historyRepo.js` per [data-model.md](data-model.md) (`PublishingHistoryRecord.id`, `PublishingHistoryRecord.workspaceId`, `PublishingHistoryRecord.accountId`, `PublishingHistoryRecord.platform`, `PublishingHistoryRecord.accountLabel`, `PublishingHistoryRecord.postType`, `PublishingHistoryRecord.caption`, `PublishingHistoryRecord.mediaReference`, `PublishingHistoryRecord.mode`, `PublishingHistoryRecord.isMock`, `PublishingHistoryRecord.status`, `PublishingHistoryRecord.creationId`, `PublishingHistoryRecord.publishedMediaId`, `PublishingHistoryRecord.failedStage`, `PublishingHistoryRecord.errorMessage`, `PublishingHistoryRecord.createdAt`, `OperationLogEntry.id`, `OperationLogEntry.historyId`, `OperationLogEntry.platform`, `OperationLogEntry.mode`, `OperationLogEntry.operation`, `OperationLogEntry.method`, `OperationLogEntry.endpoint`, `OperationLogEntry.httpStatus`, `OperationLogEntry.outcome`, `OperationLogEntry.message`, `OperationLogEntry.createdAt`)
- [X] T012 Implement single-admin authentication in `backend/src/services/adminAuthService.js`, `backend/src/controllers/authController.js`, and `backend/src/routes/authRoutes.js` (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`)
- [X] T013 [P] Implement session auth guard and mutation CSRF middleware in `backend/src/middleware/requireAdminAuth.js` and `backend/src/middleware/csrfGuard.js`
- [X] T014 [P] Implement extensible provider registry contract in `backend/src/providers/providerRegistry.js`
- [X] T015 [P] Update `backend/src/services/apiLogService.js` to persist sanitized `OperationLogEntry` rows via `historyRepo.js` while preserving V1 redaction
- [X] T016 [P] Extend `backend/src/utils/httpClient.js` to support optional `multipart/form-data` uploads alongside JSON and form-urlencoded requests
- [X] T017 [P] Update `frontend/src/services/apiClient.js` with `credentials: 'include'`, `X-Requested-With` CSRF header, `FormData` support, and V2 auth/oauth/account/provider/history methods
- [X] T018 Wire SQLite initialization, `cookie-parser`, `/api/auth`, `/api/health`, and `errorMiddleware.js` in `backend/src/app.js` and `backend/src/server.js`

**Checkpoint**: Foundation ready — single-admin auth, SQLite schema, encryption at rest, CSRF protection, and provider registry are operational.

---

## Phase 3: User Story 1 - Connect Multiple Social Accounts via Official Authorization (Priority: P1) 🎯 MVP Slice 1

**Goal**: Enable authenticated workspace operators to connect multiple Instagram Professional accounts and Facebook Pages (including external client accounts via official Meta OAuth or Mock Connect), store encrypted tokens securely on the backend, verify status, and disconnect accounts.

**Independent Test**: Sign in as admin, trigger `GET /api/oauth/meta/start` (or `POST /api/oauth/mock/connect`), verify CSRF `state` validation and replay rejection on callback, verify personal Instagram accounts are excluded, confirm connected accounts render with platform icon/name/username/status, and verify Disconnect deletes encrypted credentials.

- [X] T019 [P] [US1] Implement Meta OAuth and Mock Connect orchestration in `backend/src/services/oauthService.js` (single-use `OAuthState` validation, code-to-token exchange, Page + IG Professional discovery filtering out personal IG accounts, AES-256-GCM storage) **[External Meta Config Required: Valid OAuth Redirect URIs, approved scopes, and Meta App Review + Advanced Access for external client accounts]**
- [X] T020 [P] [US1] Implement account listing, connection verification, expiry status updates, and disconnect revocation/cleanup in `backend/src/services/accountService.js`
- [X] T021 [US1] Implement `backend/src/controllers/oauthController.js` and `backend/src/routes/oauthRoutes.js` (`GET /api/oauth/meta/start`, `GET /api/oauth/meta/callback`, `POST /api/oauth/mock/connect`), and mount `/api/oauth` in `backend/src/app.js`
- [X] T022 [US1] Update `backend/src/controllers/accountController.js` and `backend/src/routes/accountRoutes.js` (`GET /api/accounts`, `GET /api/accounts/:id/verify`, `POST /api/accounts/:id/disconnect`, plus `/api/providers` endpoint), and mount them in `backend/src/app.js`
- [X] T023 [P] [US1] Create `frontend/src/pages/LoginPage.jsx` for single-admin workspace sign-in
- [X] T024 [P] [US1] Create `frontend/src/components/PlatformBadge.jsx` with clean inline SVG platform icons and status badges
- [X] T025 [P] [US1] Refactor `frontend/src/components/AccountStatusCard.jsx` to display individual account platform icon, display name, username, status, and verify/disconnect controls
- [X] T026 [US1] Create `frontend/src/pages/ConnectedAccountsPage.jsx` with official Meta OAuth Connect action, Mock Connect helper (when in Mock Mode), and loading/empty/error states
- [X] T027 [US1] Add automated tests for AES-256-GCM encryption/tamper rejection, admin auth `401` enforcement, OAuth CSRF `state` replay protection, personal IG filtering, and Disconnect credential deletion in `backend/tests/cryptoAndAuth.test.js`

**Checkpoint**: User Story 1 complete — multi-account OAuth + Mock connections, encrypted token storage, and account management work end-to-end.

---

## Phase 4: User Story 2 - Compose, Preview, Validate, and Publish to a Selected Account (Priority: P1) 🎯 MVP Slice 2

**Goal**: Enable selecting any active connected Instagram Professional account or Facebook Page, applying platform-specific validation (IG: `imageUrl` + optional caption; FB Page: text-only, `imageUrl`, or optional image upload), previewing, and publishing strictly to the selected account.

**Independent Test**: Select an Instagram account and a Facebook Page in turn (in Mock Mode and mocked Live Mode), verify platform-specific validation blocks invalid requests before upstream calls, verify two-stage IG publishing and FB Page text/URL/upload publishing target only the selected account, and verify expired-token responses update account status to `expired`.

- [X] T028 [P] [US2] Implement `backend/src/providers/instagramProvider.js` preserving V1 two-stage `POST /{ig_user_id}/media` → `POST /{ig_user_id}/media_publish`, `GET /{ig_user_id}?fields=id,username`, and Mock Mode simulation per [data-model.md](data-model.md) (`PostSubmission.imageUrl`, `PostSubmission.caption`)
- [X] T029 [P] [US2] Implement `backend/src/providers/facebookPageProvider.js` supporting text-only (`/{page_id}/feed`), image URL (`/{page_id}/photos`), multipart upload (`/{page_id}/photos`), connection check, and Mock Mode simulation per [data-model.md](data-model.md) (`PostSubmission.caption`, `PostSubmission.imageUrl`, `PostSubmission.imageFile`) **[External Meta Config Required: Facebook Page permissions and Advanced Access for external client Pages]**
- [X] T030 [P] [US2] Implement multipart image upload middleware in `backend/src/middleware/uploadMiddleware.js` (`multer.memoryStorage()`, image MIME check, `<= 10 MB`) per [data-model.md](data-model.md) (`PostSubmission.imageFile`)
- [X] T031 [US2] Implement `backend/src/services/publishService.js` enforcing workspace ownership and `active` status, provider validation, server-only credential decryption, publishing dispatch, token-expiry status updates, and `PublishingHistoryRecord` + `OperationLogEntry` persistence per [data-model.md](data-model.md) (`PostSubmission.accountId`)
- [X] T032 [US2] Update `backend/src/controllers/postController.js`, `backend/src/routes/postRoutes.js`, and `backend/src/middleware/validatePublishInput.js` to accept JSON or `multipart/form-data` on `POST /api/posts/publish`
- [X] T033 [P] [US2] Extend `frontend/src/utils/validators.js` with provider-capability-aware validation for Instagram Professional and Facebook Pages
- [X] T034 [P] [US2] Update `frontend/src/components/ImagePreviewPanel.jsx` to preview `imageUrl`, local uploaded `File` objects, and Facebook Page text-only post previews
- [X] T035 [US2] Refactor `frontend/src/components/PostComposerCard.jsx` and create `frontend/src/pages/CreatePostPage.jsx` with target account selector, platform-adaptive fields, preview, `PublishResultBanner.jsx`, and `ApiLogsPanel.jsx`
- [X] T036 [US2] Add automated tests for Instagram 2-stage flow, Facebook Page text/URL/upload flows, platform validation (`400`), inactive/expired account blocking, upstream token-expiry detection, and zero token leakage in `backend/tests/providers.test.js`

**Checkpoint**: User Stories 1 and 2 complete — full multi-account connection and platform-specific single-target publishing work end-to-end.

---

## Phase 5: User Story 3 - Navigate a Multi-Page SaaS Dashboard & Inspect Overview Activity (Priority: P2)

**Goal**: Provide a clean, responsive SaaS dashboard with persistent sidebar navigation across Overview, Connected Accounts, Create Post, and Publishing History views with consistent loading, empty, error, and success states.

**Independent Test**: Sign in, navigate across all sidebar routes on desktop and mobile viewports, verify Overview summarizes connected accounts and recent publishing activity, and verify empty/loading/error states render cleanly without horizontal overflow.

- [X] T037 [P] [US3] Implement `backend/src/controllers/overviewController.js` and `backend/src/routes/overviewRoutes.js` (`GET /api/overview`), mounting `/api/overview` in `backend/src/app.js`
- [X] T038 [P] [US3] Create `frontend/src/components/layout/StateFeedback.jsx` with clean loading skeleton, empty state, and error state components
- [X] T039 [P] [US3] Create `frontend/src/components/layout/DashboardLayout.jsx` with responsive SaaS sidebar navigation, mobile drawer, active mode badge, and admin sign-out action
- [X] T040 [P] [US3] Create `frontend/src/pages/OverviewPage.jsx` displaying connected account counts, health breakdown, recent publishing activity, and quick actions
- [X] T041 [US3] Update `frontend/src/App.jsx` and `frontend/src/main.jsx` with `react-router-dom` protected routes (`/login`, `/`, `/accounts`, `/create`, `/history`) and session hydration

**Checkpoint**: User Stories 1, 2, and 3 complete — multi-page SaaS navigation and Overview dashboard operational.

---

## Phase 6: User Story 4 - Track Persistent Publishing History & Inspect Post Details (Priority: P2)

**Goal**: Persist all publish attempts (successes and failures) across sessions and provide a strictly read-only Publishing History page with filters and a Post Detail inspection view.

**Independent Test**: Publish multiple posts (including a simulated failure), reload the page and restart the backend, open Publishing History, filter by platform/status, open Post Detail to inspect stage logs and returned media ID, and verify no edit/delete UI or endpoints exist.

- [X] T042 [P] [US4] Implement `backend/src/services/historyService.js`, `backend/src/controllers/historyController.js`, and `backend/src/routes/historyRoutes.js` (`GET /api/history`, `GET /api/history/:id`, strictly read-only), mounting `/api/history` in `backend/src/app.js`
- [X] T043 [P] [US4] Update `backend/src/controllers/logController.js` and `backend/src/routes/logRoutes.js` to query and clear persisted `operation_logs`
- [X] T044 [US4] Create `frontend/src/pages/PublishingHistoryPage.jsx` displaying platform, account, caption, status, timestamp, returned media ID, filters, and a strictly read-only Post Detail drawer/modal with linked sanitized logs
- [X] T045 [US4] Add automated tests in `backend/tests/history.test.js` verifying persistent history across DB re-reads, filtering, post detail log linking, auth enforcement (`401`), and absence of edit/delete endpoints

**Checkpoint**: User Stories 1–4 complete — persistent read-only publishing history and post details work across restarts.

---

## Phase 7: User Story 5 - Preserve V1 Instagram Capabilities & Extensible Provider Design (Priority: P3)

**Goal**: Ensure existing V1 Instagram publishing tests, validation, redaction, and Mock Mode UX remain intact and verify provider extensibility for future platforms (LinkedIn, YouTube).

**Independent Test**: Run V1 regression tests (`validators.test.js`, `publish.test.js`) and verify Mock Mode and registering an additional mock provider in `providerRegistry.js` requires zero controller modifications.

- [X] T046 [P] [US5] Update `backend/tests/validators.test.js` and `backend/tests/publish.test.js` so all V1 single-image Instagram publishing, Mock Mode, validation, and redaction regression checks pass against the V2 provider architecture
- [X] T047 [P] [US5] Verify `frontend/src/components/ApiLogsPanel.jsx` and `frontend/src/components/PublishResultBanner.jsx` preserve V1 diagnostic clarity and prominent Mock Mode labels
- [X] T048 [US5] Add a provider-extensibility contract test in `backend/tests/providers.test.js` verifying a newly registered mock provider exposes capabilities cleanly via `providerRegistry.js` without controller changes

**Checkpoint**: All user stories (`US1`–`US5`) complete and regression-verified.

---

## Phase 8: Polish, Documentation & Verification

**Purpose**: Complete V2 architecture/OAuth/App Review documentation, responsive UI polish, automated test & build gates, and end-to-end validation.

- [X] T049 [P] Create `docs/multi-platform-architecture.md` documenting provider architecture, Meta OAuth flow, platform permissions, environment variables, SQLite database schema, setup instructions, testing, and explicit Meta App Review / Advanced Access requirements **[External Meta Config Required: Document exact Meta App settings & App Review prerequisites]**
- [X] T050 [P] Update `README.md` with V2 multi-platform setup, admin login configuration, encryption key generation, Mock vs. Live OAuth instructions, and Meta App Review notes while preserving `docs/instagram-api-tester/SRS.md` untouched
- [X] T051 [P] Audit responsive Tailwind layout, typography, spacing, and loading/empty/error/success states across all views in `frontend/src/pages/` and `frontend/src/components/`
- [X] T052 Run full backend test suite (`npm test` in `backend/`), frontend production build (`npm run build` in `frontend/`), and Git ignore / secret-hygiene verification (`git check-ignore`, plaintext token scan)
- [ ] T053 Execute end-to-end walkthrough scenarios in `specs/002-multi-platform-social-management/quickstart.md` (Mock Mode multi-platform walkthrough locally; Live Meta OAuth walkthrough gated on external Meta App setup) **[External Meta Config Required for Live Walkthrough]**

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup & Governance Gate)**: No dependencies — `T001` (constitution amendment) gates coding start; `T002`–`T004` initialize environment & packages.
- **Phase 2 (Foundational)**: Depends on Phase 1 (`T001`–`T004`) — **BLOCKS** all user stories (`US1`–`US5`).
- **Phase 3 (US1, P1 — Account Connection & Auth)**: Depends on Phase 2 (`T005`–`T018`).
- **Phase 4 (US2, P1 — Multi-Platform Composer & Publishing)**: Depends on Phase 2 (`T005`–`T018`) and Phase 3 (`T020`, `T022`, `T024` for account records & badges).
- **Phase 5 (US3, P2 — SaaS Dashboard & Overview)**: Depends on Phase 2 (`T012`, `T017`) and integrates pages from Phase 3 (`T023`, `T026`) and Phase 4 (`T035`).
- **Phase 6 (US4, P2 — Persistent Publishing History)**: Depends on Phase 2 (`T011`, `T015`) and Phase 4 (`T031`).
- **Phase 7 (US5, P3 — V1 Regression & Extensibility)**: Depends on Phases 3–4 (`T028`, `T031`).
- **Phase 8 (Polish & Documentation)**: Depends on completion of Phases 3–7.

### Parallel Opportunities

- **Phase 1**: `T002` and `T003` run in parallel while `T001` is reviewed.
- **Phase 2**: `T006`, `T007`, `T008` run in parallel; `T010`, `T011`, `T013`, `T014`, `T015`, `T016`, `T017` run in parallel before `T018`.
- **Phase 3 (US1)**: `T019`, `T020`, `T023`, `T024`, `T025` run in parallel before `T021`, `T022`, `T026`, `T027`.
- **Phase 4 (US2)**: `T028`, `T029`, `T030`, `T033`, `T034` run in parallel before `T031`, `T032`, `T035`, `T036`.
- **Phase 5 (US3)**: `T037`, `T038`, `T039`, `T040` run in parallel before `T041`.
- **Phase 6 (US4)**: `T042` and `T043` run in parallel before `T044` and `T045`.
- **Phase 8**: `T049`, `T050`, `T051` run in parallel before `T052` and `T053`.

---

## Implementation Strategy

### Incremental Delivery Order

1. **Gate + Foundation (`T001`–`T018`)**: Ratify V2 constitution amendment, stand up SQLite schema, AES-256-GCM encryption, single-admin auth, CSRF guard, and provider registry.
2. **MVP Slice 1 (`T019`–`T027`, US1)**: Admin login + Meta OAuth / Mock Connect + encrypted multi-account management.
3. **MVP Slice 2 (`T028`–`T036`, US2)**: Instagram Professional & Facebook Page providers + platform-aware composer + live/mock publishing.
4. **SaaS UX & History (`T037`–`T045`, US3 & US4)**: Sidebar layout, Overview dashboard, and persistent read-only Publishing History + Post Detail inspection.
5. **Regression & Docs (`T046`–`T053`, US5 & Polish)**: V1 regression suite, provider extensibility verification, architecture/Meta App Review documentation, and quickstart validation.
