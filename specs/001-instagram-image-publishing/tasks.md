# Tasks: Instagram Single Image Content Publishing Demo

**Input**: Design documents from `/specs/001-instagram-image-publishing/`  
**Prerequisites**: [plan.md](plan.md) (required), [spec.md](spec.md) (required), [research.md](research.md), [data-model.md](data-model.md), [api-contracts.md](contracts/api-contracts.md), [quickstart.md](quickstart.md)

**Tests**: Backend unit and mocked-Meta integration tests (`node --test`) are included per [plan.md](plan.md) and `.specify/memory/constitution.md`.

**Organization**: Tasks are grouped by user story so each story can be implemented and tested independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (`[US1]`, `[US2]`, `[US3]`, `[US4]`)
- Exact file paths are included in every task description.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Align environment templates, test scripts, and baseline proxy configuration.

- [X] T001 Update `backend/.env.example` with non-secret placeholder keys matching [data-model.md](data-model.md) (`PublishingConfiguration.publishMode`, `PublishingConfiguration.metaApiBaseUrl`, `PublishingConfiguration.igUserId`, `PublishingConfiguration.metaAccessToken`, `PublishingConfiguration.requestTimeoutMs`)
- [X] T002 [P] Add `"test": "node --test tests/*.test.js"` script to `backend/package.json`
- [X] T003 [P] Verify `/api` dev proxy target in `frontend/vite.config.js` and baseline folders `backend/src/` and `frontend/src/`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core server configuration, security redaction, validation, error normalization, transient logging, and frontend API client required before any user story.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T004 Implement environment config loader and validation in `backend/src/config/env.js` per [data-model.md](data-model.md) (`PublishingConfiguration.publishMode`, `PublishingConfiguration.metaApiBaseUrl`, `PublishingConfiguration.igUserId`, `PublishingConfiguration.metaAccessToken`, `PublishingConfiguration.requestTimeoutMs`)
- [X] T005 [P] Implement recursive token/secret scrubber in `backend/src/utils/redactor.js`
- [X] T006 [P] Implement upstream HTTP client wrapper with timeout and safe error extraction in `backend/src/utils/httpClient.js` per [data-model.md](data-model.md) (`PublishingConfiguration.requestTimeoutMs`)
- [X] T007 [P] Implement bounded transient in-memory log service in `backend/src/services/apiLogService.js` using `redactor.js` per [data-model.md](data-model.md) (`OperationLogEntry.id`, `OperationLogEntry.timestamp`, `OperationLogEntry.mode`, `OperationLogEntry.operation`, `OperationLogEntry.method`, `OperationLogEntry.endpoint`, `OperationLogEntry.httpStatus`, `OperationLogEntry.outcome`, `OperationLogEntry.message`)
- [X] T008 [P] Implement server-side input validators in `backend/src/utils/validators.js` per [data-model.md](data-model.md) (`PublishingRequest.imageUrl`, `PublishingRequest.caption`)
- [X] T009 Implement centralized error normalizer and redaction handler in `backend/src/middleware/errorMiddleware.js` per [api-contracts.md](contracts/api-contracts.md)
- [X] T010 [P] Implement `GET /api/health` route in `backend/src/routes/healthRoutes.js` reporting non-sensitive mode per [api-contracts.md](contracts/api-contracts.md) and [data-model.md](data-model.md) (`PublishingConfiguration.publishMode`)
- [X] T011 [P] Implement frontend REST client wrapper in `frontend/src/services/apiClient.js` matching the standard response envelope in [api-contracts.md](contracts/api-contracts.md)
- [X] T012 Wire foundational routes (`healthRoutes.js`) and `errorMiddleware.js` in `backend/src/app.js` and `backend/src/server.js`

**Checkpoint**: Foundation ready — user story implementation can now begin.

---

## Phase 3: User Story 1 - Publish a Single Image Post with Caption (Priority: P1) 🎯 MVP

**Goal**: Allow a user to submit a public image URL and caption, execute two-stage live Instagram publishing (`POST /{ig_user_id}/media` → `POST /{ig_user_id}/media_publish`) using server-managed credentials, and display the published media ID or actionable failure message.

**Independent Test**: Submit a valid `imageUrl` and `caption` via `POST /api/posts/publish` (with mocked or live Meta responses) and verify Stage 1 container creation runs before Stage 2 publish, overall success returns `publishedMediaId`, stage failures report `MEDIA_CREATE_FAILED` or `MEDIA_PUBLISH_FAILED`, and zero tokens appear in responses or logs.

### Implementation for User Story 1

- [X] T013 [P] [US1] Implement live two-stage Instagram publishing (`POST /{ig_user_id}/media` and `POST /{ig_user_id}/media_publish`) in `backend/src/services/instagramService.js` per [api-contracts.md](contracts/api-contracts.md) and [data-model.md](data-model.md) (`PublishingResult.mode`, `PublishingResult.isMock`, `PublishingResult.published`, `PublishingResult.publishedMediaId`, `PublishingResult.creationId`, `PublishingResult.failedStage`)
- [X] T014 [P] [US1] Implement publish request validation middleware in `backend/src/middleware/validatePublishInput.js` per [data-model.md](data-model.md) (`PublishingRequest.imageUrl`, `PublishingRequest.caption`)
- [X] T015 [US1] Implement `backend/src/controllers/postController.js` and `backend/src/routes/postRoutes.js` (`POST /api/posts/publish`), and mount `/api/posts` in `backend/src/app.js` per [api-contracts.md](contracts/api-contracts.md)
- [X] T016 [P] [US1] Create `frontend/src/components/PostComposerCard.jsx` with `imageUrl` input, `caption` textarea, in-flight loading lock, and explicit Publish button
- [X] T017 [P] [US1] Create `frontend/src/components/PublishResultBanner.jsx` rendering success (`publishedMediaId`, `creationId`) or error details per [data-model.md](data-model.md) (`PublishingResult.published`, `PublishingResult.publishedMediaId`, `PublishingResult.creationId`, `PublishingResult.failedStage`)
- [X] T018 [US1] Integrate `PostComposerCard`, `PublishResultBanner`, and `apiClient` publish submission in `frontend/src/App.jsx`
- [X] T019 [US1] Add automated tests for live two-stage success, Stage 1 failure abort, Stage 2 partial failure, missing live config, and zero token leakage in `backend/tests/publish.test.js`

**Checkpoint**: User Story 1 (MVP) is complete and independently testable.

---

## Phase 4: User Story 2 - Preview Image and Validate Inputs Before Publishing (Priority: P2)

**Goal**: Render a live browser image preview alongside the caption before submission and provide immediate client-side validation feedback on invalid URLs or oversized captions.

**Independent Test**: Enter valid, malformed, unsupported-scheme, and broken-preview image URLs plus captions of varying lengths in `PostComposerCard` and verify preview rendering, non-blocking preview load warning, and pre-submit validation errors without invoking `POST /api/posts/publish`.

### Implementation for User Story 2

- [X] T020 [P] [US2] Implement client-side URL and caption validation helpers in `frontend/src/utils/validators.js` per [data-model.md](data-model.md) (`PublishingRequest.imageUrl`, `PublishingRequest.caption`)
- [X] T021 [P] [US2] Create `frontend/src/components/ImagePreviewPanel.jsx` displaying `idle`, `loading`, `loaded`, and non-blocking warning `error` states alongside caption preview
- [X] T022 [US2] Wire `frontend/src/utils/validators.js` feedback and `ImagePreviewPanel` into `frontend/src/components/PostComposerCard.jsx`
- [X] T023 [P] [US2] Add unit tests for URL scheme/credential validation, caption limits, and `redactor.js` secret scrubbing in `backend/tests/validators.test.js`

**Checkpoint**: User Stories 1 and 2 work independently with pre-publish visual review and validation.

---

## Phase 5: User Story 3 - Test Publishing Safely in Explicit Mock Mode (Priority: P2)

**Goal**: Support server-configured `PUBLISH_MODE=mock` returning simulated container/media IDs and clearly marking both UI state and API responses so mock outputs are never mistaken for live Instagram posts.

**Independent Test**: Run the backend with `PUBLISH_MODE=mock`, submit invalid and valid posts, verify validation errors still trigger (`400`), valid submissions return `isMock: true` and `mock_media_*` IDs with zero external network calls, and the UI displays a prominent Mock Mode banner and simulated result badge.

### Implementation for User Story 3

- [X] T024 [US3] Add explicit `mock` simulation branch in `backend/src/services/instagramService.js` returning simulated IDs and logs per [api-contracts.md](contracts/api-contracts.md) and [data-model.md](data-model.md) (`PublishingResult.mode`, `PublishingResult.isMock`, `PublishingResult.publishedMediaId`, `PublishingResult.creationId`)
- [X] T025 [P] [US3] Update `frontend/src/components/PublishResultBanner.jsx` and `frontend/src/App.jsx` to show a prominent Mock Mode banner and simulated-output label whenever `mode === "mock"` or `isMock === true`
- [X] T026 [US3] Add automated mock-mode validation and `isMock: true` contract tests in `backend/tests/publish.test.js`

**Checkpoint**: User Stories 1, 2, and 3 work independently in both mock and live modes.

---

## Phase 6: User Story 4 - View Server-Configured Account Context & Sanitized Operation Logs (Priority: P3)

**Goal**: Automatically fetch and display target Instagram account ID, username, and operating mode readiness on dashboard load, and display transient sanitized operation logs for each stage.

**Independent Test**: Open the dashboard in mock and live modes (including simulated live lookup failure), verify `GET /api/account` renders mode/account readiness (disabling live publish when `ready === false`), and verify `ApiLogsPanel` displays sanitized `OperationLogEntry` records and supports `DELETE /api/logs`.

### Implementation for User Story 4

- [X] T027 [P] [US4] Add `fetchAccountSummary` (mock + live Graph API `v27.0` account lookup) to `backend/src/services/instagramService.js` per [api-contracts.md](contracts/api-contracts.md) and [data-model.md](data-model.md) (`AccountSummary.mode`, `AccountSummary.ready`, `AccountSummary.account`, `AccountSummary.warning`)
- [X] T028 [US4] Implement `backend/src/controllers/accountController.js` and `backend/src/routes/accountRoutes.js` (`GET /api/account`), and mount `/api/account` in `backend/src/app.js` per [api-contracts.md](contracts/api-contracts.md)
- [X] T029 [P] [US4] Implement `backend/src/controllers/logController.js` and `backend/src/routes/logRoutes.js` (`GET /api/logs`, `DELETE /api/logs`), and mount `/api/logs` in `backend/src/app.js` per [api-contracts.md](contracts/api-contracts.md)
- [X] T030 [P] [US4] Create `frontend/src/components/AccountStatusCard.jsx` displaying `mode`, `ready`, `igUserId`, `username`, and sanitized `warning` per [data-model.md](data-model.md) (`AccountSummary.mode`, `AccountSummary.ready`, `AccountSummary.account`, `AccountSummary.warning`)
- [X] T031 [P] [US4] Create `frontend/src/components/ApiLogsPanel.jsx` rendering transient sanitized logs and clear-logs trigger per [data-model.md](data-model.md) (`OperationLogEntry.id`, `OperationLogEntry.timestamp`, `OperationLogEntry.mode`, `OperationLogEntry.operation`, `OperationLogEntry.method`, `OperationLogEntry.endpoint`, `OperationLogEntry.httpStatus`, `OperationLogEntry.outcome`, `OperationLogEntry.message`)
- [X] T032 [US4] Integrate `AccountStatusCard`, `ApiLogsPanel`, initial `/api/account` + `/api/logs` hydration, and publish lock when `ready === false` in `frontend/src/App.jsx`

**Checkpoint**: All four user stories are complete and independently functional.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Responsive UX verification, full automated test + build gates, quickstart E2E validation, and documentation updates.

- [X] T033 [P] Verify responsive Tailwind CSS layout across mobile, tablet, and desktop viewports in `frontend/src/App.jsx`, `frontend/src/components/PostComposerCard.jsx`, `frontend/src/components/AccountStatusCard.jsx`, and `frontend/src/components/ApiLogsPanel.jsx`
- [X] T034 Run full backend automated tests (`npm test` in `backend/`) and frontend production build (`npm run build` in `frontend/`)
- [X] T035 Execute validation scenarios in `specs/001-instagram-image-publishing/quickstart.md` (Mock Mode and Live Mode—after confirming live `GET` account-lookup query fields against the tested token) and verify zero secret exposure across UI, network, and logs
- [X] T036 [P] Update `README.md` with V1 local setup, environment configuration, and Mock/Live mode usage instructions while keeping `docs/instagram-api-tester/SRS.md` unmodified

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — starts immediately.
- **Foundational (Phase 2)**: Depends on Phase 1 (`T001`–`T003`) — **BLOCKS** all user stories (`US1`–`US4`).
- **User Story 1 (Phase 3, P1)**: Depends on Phase 2 completion — delivers the standalone MVP.
- **User Story 2 (Phase 4, P2)**: Depends on Phase 2 (`T008`, `T011`) and integrates preview/validation into `PostComposerCard.jsx` (`T016`).
- **User Story 3 (Phase 5, P2)**: Depends on Phase 2 (`T004`, `T007`) and Phase 3 (`T013`, `T017`, `T018`).
- **User Story 4 (Phase 6, P3)**: Depends on Phase 2 (`T004`–`T012`) and integrates account readiness & logs into `frontend/src/App.jsx` (`T018`).
- **Polish (Phase 7)**: Depends on completion of all desired user stories (`Phases 3–6`).

### Parallel Opportunities

- **Phase 1**: `T002` and `T003` run in parallel after/with `T001`.
- **Phase 2**: `T005`, `T006`, `T007`, `T008`, `T010`, `T011` all touch separate files and run in parallel once `T004` starts/completes.
- **Phase 3 (US1)**: `T013`, `T014`, `T016`, `T017` run in parallel before `T015` (controller/routes) and `T018` (`App.jsx` wiring).
- **Phase 4 (US2)**: `T020`, `T021`, `T023` run in parallel before `T022`.
- **Phase 6 (US4)**: `T027`, `T029`, `T030`, `T031` run in parallel before `T028` and `T032`.

---

## Parallel Example: User Story 1

```text
# Parallel backend & frontend building blocks for US1:
- T013 [P] [US1] backend/src/services/instagramService.js
- T014 [P] [US1] backend/src/middleware/validatePublishInput.js
- T016 [P] [US1] frontend/src/components/PostComposerCard.jsx
- T017 [P] [US1] frontend/src/components/PublishResultBanner.jsx

# Then wire endpoints and UI integration:
- T015 [US1] backend/src/controllers/postController.js + backend/src/routes/postRoutes.js + backend/src/app.js
- T018 [US1] frontend/src/App.jsx
- T019 [US1] backend/tests/publish.test.js
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (Setup) + Phase 2 (Foundational).
2. Complete Phase 3 (User Story 1 — `T013`–`T019`).
3. **STOP and VALIDATE**: Run `backend/tests/publish.test.js` and `frontend` build to confirm two-stage single-image publishing and zero secret exposure work end-to-end.

### Incremental Delivery

1. Setup + Foundational → Core config, redactor, validator, and health baseline ready.
2. Add **US1 (P1)** → Core single-image publishing MVP working (`T013`–`T019`).
3. Add **US2 (P2)** → Client validation and live image preview (`T020`–`T023`).
4. Add **US3 (P2)** → Explicit Mock Mode safety & simulation (`T024`–`T026`).
5. Add **US4 (P3)** → Account status readiness & sanitized operation logs (`T027`–`T032`).
6. Finish **Phase 7** → Responsive checks, full test/build gate, quickstart validation, and `README.md` update (`T033`–`T036`).
