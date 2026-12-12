# Data Model & Runtime Configuration: Real Post Scheduling & Calendar

**Feature**: `004-post-scheduling-calendar`

## SQLite Table: `scheduled_posts`

Defined in `backend/src/db/database.js`:

| Column | Type | Constraints / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | `PRIMARY KEY` | UUID identifier for scheduled post |
| `workspace_id` | `TEXT` | `NOT NULL DEFAULT 'default'` | Workspace scope |
| `account_id` | `TEXT` | `NOT NULL`, FK -> `connected_accounts(id)` | Target connected social account |
| `platform` | `TEXT` | `CHECK (platform IN ('instagram', 'facebook_page'))` | Target provider ID |
| `account_label` | `TEXT` | `NOT NULL` | Display label snapshot for calendar UI |
| `post_type` | `TEXT` | `CHECK (post_type IN ('image_url', 'image_upload', 'text'))` | Resolved post payload type |
| `caption` | `TEXT` | `NOT NULL DEFAULT ''` | Post caption or Facebook message text |
| `media_id` | `TEXT` | Nullable | Reference to `uploaded_media(id)` when uploaded |
| `image_url` | `TEXT` | Nullable | External image URL when URL mode used |
| `media_reference` | `TEXT` | Nullable | Sanitized preview/reference string |
| `scheduled_at` | `TEXT` | `NOT NULL` | Canonical UTC ISO-8601 publish timestamp (`...Z`) |
| `status` | `TEXT` | `CHECK (status IN ('pending', 'processing', 'published', 'failed', 'cancelled'))` | Scheduling lifecycle state |
| `published_at` | `TEXT` | Nullable | UTC ISO-8601 timestamp when provider confirmed |
| `history_id` | `TEXT` | Nullable | Linked `publishing_history(id)` row |
| `published_media_id` | `TEXT` | Nullable | Meta post/media ID returned on publish |
| `error_message` | `TEXT` | Nullable | Redacted error message on retry/failure |
| `retry_count` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (retry_count >= 0)` | Attempts consumed so far |
| `max_retries` | `INTEGER` | `NOT NULL DEFAULT 2 CHECK (max_retries >= 0)` | Maximum transient retries allowed |
| `next_retry_at` | `TEXT` | Nullable | UTC ISO-8601 earliest next retry timestamp |
| `created_at` | `TEXT` | `NOT NULL` | UTC creation timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | UTC last update / processing lock timestamp |

### Indexes
- `idx_scheduled_posts_workspace_due(workspace_id, status, scheduled_at)` — Fast due-job scanning (`status = 'pending'`).
- `idx_scheduled_posts_date(workspace_id, scheduled_at)` — Calendar date-range queries.

## Lifecycle State Machine

1. `pending` -> `processing` (atomic transaction claim in `scheduledPostRepo.claimForProcessing` when `scheduled_at <= now` and `(next_retry_at IS NULL OR next_retry_at <= now)`).
2. `processing` -> `published` (only after `publishService.publishToAccount` returns `result.published === true`).
3. `processing` -> `pending` (transient failure with `retry_count < max_retries`; increments `retry_count` and sets `next_retry_at`).
4. `processing` -> `failed` (deterministic error, exhausted retries, startup crash recovery via `recoverStaleProcessingJobs`, or lock timeout expiry via `recoverExpiredProcessingLocks`).
5. `pending` -> `cancelled` (user cancellation via `cancelPendingPost`).
6. `failed` -> `pending` (explicit manual retry via `retryFailedPost`, resetting `retry_count = 0`).

## Environment Variables (`backend/src/config/env.js`)

| Variable | Default | Valid Range | Purpose |
| :--- | :--- | :--- | :--- |
| `SCHEDULER_POLL_INTERVAL_MS` | `15000` | `0` – `300000` ms | Background polling interval (`0` disables timer for controlled tests) |
| `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS` | `300000` | `1000` – `3600000` ms | Max age for `'processing'` lock before automatic timeout recovery |
