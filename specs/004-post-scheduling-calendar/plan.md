# Implementation Plan: Real Post Scheduling & Publishing Calendar

**Feature**: `004-post-scheduling-calendar`  
**Status**: Completed  
**Architecture Style**: Decoupled BFF (React + Vite frontend, Node + Express + SQLite backend)

## Technical Decisions

1. **Database Persistence (`backend/src/db/database.js`, `scheduledPostRepo.js`, `mediaRepo.js`)**
   - Add additive `scheduled_posts` table and indexes without touching existing `connected_accounts` or `publishing_history` rows.
   - Protect `uploaded_media` rows referenced by `pending`/`processing` scheduled posts from premature stale-temporary cleanup in `mediaRepo.listStaleTemporaryMedia`.
   - Wrap claim and state mutations in SQLite `db.transaction(...)` helpers (`claimForProcessing`, `updatePendingPost`, `cancelPendingPost`, `retryFailedPost`, `recoverExpiredProcessingLocks`).

2. **Scheduler Execution & Reliability (`scheduledPostService.js`, `schedulerWorker.js`)**
   - Validate schedule target account, platform rules, future UTC timestamp, and Live Instagram HTTPS requirements upfront in `scheduledPostService`.
   - Run server-side `schedulerWorker` on `SCHEDULER_POLL_INTERVAL_MS` (`server.js` starts and cleanly stops on shutdown).
   - Reuse existing `publishService.publishToAccount` with attempt-scoped `idempotencyKey` (`sched_<id>_attempt_<retryCount>`) so Facebook Pages, Instagram 3-stage polling (`IN_PROGRESS -> FINISHED -> media_publish`), token redaction, token expiry handling, and `publishing_history` remain consistent with immediate publishing.
   - Classify transient errors (`5xx`, `MEDIA_CONTAINER_TIMEOUT`, `MEDIA_CONTAINER_ERROR`, `MEDIA_PUBLISH_FAILED`, etc.) for bounded retry with `next_retry_at` backoff, while failing deterministic errors (such as expired tokens) immediately.
   - Recover interrupted `processing` rows on server startup (`recoverStaleProcessingJobs`) and sweep hung locks older than `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS` on every tick (`recoverExpiredProcessingLocks`) so no job stays locked indefinitely or double-publishes silently.

3. **Frontend Publishing Calendar & Composer Integration**
   - Pure local-timezone/UTC conversion and range window math in `frontend/src/utils/calendarUtils.js`.
   - `PostComposerCard.jsx` & `CreatePostPage.jsx` support **Publish Now** and **Schedule Post** modes plus `/create?timing=schedule` deep-linking from Calendar & Overview.
   - `CalendarPage.jsx` renders **Month**, **Week**, and **Day** views, **Prev / Today / Next** controls, Platform/Account/Status filters, chronological range table, read/edit detail modal with inline destructive-cancel confirmation, rescheduling, and manual retry of failed posts.

4. **Verification Strategy**
   - Backend integration tests (`backend/tests/scheduledPosts.test.js`) using isolated `:memory:` and `os.tmpdir()` SQLite instances and controlled `fetchImpl` test doubles (zero live social posts created during tests).
   - Frontend utility unit tests (`frontend/tests/calendarUtils.test.js`) and Vite production build verification.
