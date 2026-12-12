# Feature Specification: Real Post Scheduling & Publishing Calendar

**Feature Branch**: `004-post-scheduling-calendar`  
**Status**: Implemented  
**Prerequisites**: [`specs/002-multi-platform-social-management/spec.md`](../002-multi-platform-social-management/spec.md), [`specs/003-direct-media-upload/spec.md`](../003-direct-media-upload/spec.md)

## Overview

Social Studio allows authenticated workspace administrators to schedule real single-image and text posts to connected **Facebook Pages** and **Instagram Professional** accounts for future publishing in UTC, automatically process due jobs via a persistent background scheduler backed by official Meta Graph API providers, and manage scheduled posts across **Monthly**, **Weekly**, and **Daily** views in a **Publishing Calendar**.

---

## User Scenarios & Testing

### User Story 1 - Schedule Future Posts from Composer (Priority: P1)

As a workspace administrator, I can switch the Post Composer between **Publish Now** and **Schedule Post**, pick a future local date and time, select an active connected Facebook Page or Instagram Professional account, attach uploaded media or an image URL (or text for Facebook), and save the scheduled post in UTC.

**Acceptance Scenarios**:
1. Scheduling with a future ISO timestamp saves a `pending` record in SQLite normalized to canonical UTC (`...Z`), returns HTTP `201`, and retains linked temporary `uploaded_media` across stale-media TTL sweeps while `pending` or `processing`.
2. Scheduling with a past timestamp is rejected (`400 VALIDATION_ERROR`), unknown accounts return `404 ACCOUNT_NOT_FOUND`, disconnected/expired accounts return `400 ACCOUNT_NOT_ACTIVE`, and live Instagram schedules using local-only non-HTTPS uploads are blocked with `400 PUBLIC_HTTPS_STORAGE_REQUIRED`.
3. Immediate publishing (**Publish Now**) remains untouched and functional.

---

### User Story 2 - Reliable Background Execution, Crash Recovery & Retries (Priority: P1)

As a workspace administrator, I need scheduled posts to execute automatically when due via the existing real Meta publishing service, survive server restarts without duplicate publishing, bound transient retries, and recover hung processing locks.

**Acceptance Scenarios**:
1. Due `pending` posts are claimed atomically (`status = 'processing'`) in a database transaction so concurrent ticks or duplicate calls cannot double-publish.
2. Scheduler invokes `publishService.publishToAccount` with an attempt-scoped `idempotencyKey`, supports Instagram's `IN_PROGRESS -> FINISHED` container polling and Facebook Page text/photo publishing, and only marks `published` when provider confirmation succeeds (`published === true`).
3. Transient provider/storage failures retry up to `max_retries` (`2`) with backoff (`next_retry_at`); deterministic errors (including expired/invalidated tokens) immediately mark the job `failed` without retrying and update account state when token revocation occurs.
4. On server startup, any interrupted `processing` rows transition to `failed` with recovery guidance rather than re-publishing silently. During steady-state execution, processing locks older than `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS` are also transitioned to `failed` on periodic ticks.

---

### User Story 3 - Publishing Calendar Views & Lifecycle Management (Priority: P2)

As a workspace administrator, I can browse scheduled posts across **Month**, **Week**, and **Day** calendar views in my local timezone, filter by platform, connected account, and status, inspect full execution logs and previews, edit/reschedule or cancel `pending` posts (with confirmation), and manually retry `failed` posts.

**Acceptance Scenarios**:
1. Calendar queries `GET /api/scheduled-posts` with UTC date bounds for the active Month/Week/Day window plus `platform`, `accountId`, and `status` filters, and renders posts on their corresponding local calendar date.
2. Navigation controls (**Prev**, **Today**, **Next**, view switcher) and the `+ Schedule Post` handoff to `/create?timing=schedule` work seamlessly.
3. Editing/rescheduling a `pending` post updates caption, media/image, or future timestamp; cancelling requires explicit inline confirmation before calling `POST /api/scheduled-posts/:id/cancel`; editing or cancelling non-pending posts returns `409 SCHEDULED_POST_LOCKED`.
4. Failed posts expose a **Retry Publishing Now** action (`POST /api/scheduled-posts/:id/retry`).

---

## Functional Requirements

- **FR-001**: Persist scheduled posts in SQLite table `scheduled_posts` with UTC timestamps (`scheduled_at`, `published_at`, `next_retry_at`, `created_at`, `updated_at`) and enforced statuses (`pending`, `processing`, `published`, `failed`, `cancelled`).
- **FR-002**: Protect all `/api/scheduled-posts` routes with existing `requireAdminAuth` and `csrfGuard`.
- **FR-003**: Validate account existence, `active` connection status, live-mode mock restrictions, platform post rules, and live Instagram public HTTPS storage before saving or retrying.
- **FR-004**: Retain temporary uploaded media referenced by `pending` or `processing` scheduled posts during stale-upload cleanup sweeps and promote to `published` on confirmed publish.
- **FR-005**: Run a background scheduler worker configurable via `SCHEDULER_POLL_INTERVAL_MS` and `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS` without relying on frontend timers.
- **FR-006**: Claim due jobs atomically via SQLite transactions, prevent duplicate publishing across overlapping ticks, and record `history_id`, `published_media_id`, and scrubbed logs.
- **FR-007**: Recover interrupted `processing` jobs on server startup and expired `processing` locks periodically without silent deletion or duplicate execution.
- **FR-008**: Provide Monthly, Weekly, and Daily calendar views, chronological range table, local timezone display with UTC transparency, filters, destructive-cancel confirmation, and detail modal.
