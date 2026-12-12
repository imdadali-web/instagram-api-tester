# Tasks: Real Post Scheduling & Publishing Calendar

**Input**: `spec.md`, `plan.md`, `data-model.md`, `contracts/api-contracts.md`

## Phase 1: Configuration & Database Foundation
- [X] T001 Add `SCHEDULER_POLL_INTERVAL_MS` and `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS` parsing/validation in `backend/src/config/env.js` and placeholders in `backend/.env.example`
- [X] T002 Add `scheduled_posts` schema and indexes in `backend/src/db/database.js`
- [X] T003 Exclude active `pending`/`processing` scheduled media references from stale-upload cleanup in `backend/src/db/mediaRepo.js`
- [X] T004 Implement `backend/src/db/scheduledPostRepo.js` with SQLite transactions for atomic `claimForProcessing`, CRUD, active-media conflict checks, overview queue counts, date/account/platform/status filtering, startup crash recovery, and timeout lock recovery

## Phase 2: Scheduling Service & Background Worker
- [X] T005 Implement `backend/src/services/scheduledPostService.js` for UTC normalization, future-time/account/HTTPS/shared-media validation, detail loading with history logs, edit/reschedule, cancel, and manual retry
- [X] T006 Implement `backend/src/services/schedulerWorker.js` for startup recovery, expired processing-lock sweeps, due job scanning, `publishService.publishToAccount` reuse, bounded retries, and redacted operation logs
- [X] T007 Wire `scheduledPostController.js`, `scheduledPostRoutes.js` (`/api/scheduled-posts`), `overviewController.js`, `app.js`, and `server.js` lifecycle start/stop

## Phase 3: Frontend Composer & Publishing Calendar UI
- [X] T008 Implement local-TZ/UTC helpers and Monthly/Weekly/Daily calendar window math in `frontend/src/utils/calendarUtils.js`
- [X] T009 Add scheduling API methods to `frontend/src/services/apiClient.js`
- [X] T010 Update `frontend/src/components/PostComposerCard.jsx` and `frontend/src/pages/CreatePostPage.jsx` with `Publish Now` / `Schedule Post` toggle, date/time inputs, and `?timing=schedule` deep-link support
- [X] T011 Implement `frontend/src/pages/CalendarPage.jsx` with Month/Week/Day views, navigation, Platform/Account/Status filters, detail modal, edit/reschedule, inline destructive-cancel confirmation, and failed-post retry
- [X] T012 Wire `/calendar` route, Overview scheduled queue banner, and navigation in `frontend/src/App.jsx`, `frontend/src/components/layout/DashboardLayout.jsx`, and `frontend/src/pages/OverviewPage.jsx`

## Phase 4: Automated Testing & SDD Documentation
- [X] T013 Add integration & unit tests in `backend/tests/scheduledPosts.test.js` covering UTC persistence, DB reopen recovery, auth/CSRF, missing/disconnected accounts, Calendar filters, Facebook & Instagram publishing, container polling, duplicate/atomic claim prevention, retries, expired tokens, crash recovery, and expired lock timeout sweeps
- [X] T014 Add frontend calendar utility tests in `frontend/tests/calendarUtils.test.js`
- [X] T015 Synchronize `specs/004-post-scheduling-calendar/*`, `docs/multi-platform-architecture.md`, and `README.md`
