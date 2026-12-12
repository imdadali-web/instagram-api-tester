# Multi-Platform Social Media Management — Technical Architecture & Setup Guide

**Feature Spec**: [`specs/002-multi-platform-social-management/spec.md`](../specs/002-multi-platform-social-management/spec.md)  
**V1 SRS (Preserved)**: [`docs/instagram-api-tester/SRS.md`](instagram-api-tester/SRS.md)

---

## 1. Architecture Overview

The application uses a decoupled **Backend-for-Frontend (BFF)** architecture:
- **Frontend (`frontend/`)**: React 19 + Vite + Tailwind CSS v4 + React Router v7 SaaS dashboard with sidebar navigation (`Overview`, `Connected Accounts`, `Create Post`, `Publishing Calendar`, `Publishing History`) and single-admin login. All API calls carry `credentials: 'include'` and `X-Requested-With: XMLHttpRequest`.
- **Backend (`backend/`)**: Node.js + Express 5 server owning single-admin authentication, OAuth 2.0 flows, AES-256-GCM token encryption, input validation, provider orchestration, SQLite persistence, and credential redaction.

### Provider-Based Design (`backend/src/providers/`)
- `providerRegistry.js` maps platform IDs to self-contained provider modules exposing `metadata` (including `capabilities`), `validatePost`, `checkConnection`, `publishPost`, and `disconnect`.
- **`instagram` (`instagramProvider.js`)**: Supports Instagram Professional accounts (`business` / `creator`). Implements 3-stage container publishing: `POST /{ig_user_id}/media` (`image_url`, optional `caption`) → bounded `GET /{creation_id}?fields=status_code` polling (`IN_PROGRESS` until `FINISHED`, handling `ERROR` / `EXPIRED` / timeout safely) → `POST /{ig_user_id}/media_publish` (`creation_id`), plus explicit Mock Mode.
- **`facebook_page` (`facebookPageProvider.js`)**: Supports Facebook Pages (`text-only` via `POST /{page_id}/feed`, `imageUrl` via `POST /{page_id}/photos`, and multipart `imageFile` upload via `POST /{page_id}/photos`), plus Mock Mode.
- **Extensibility**: Future platforms (e.g., LinkedIn, YouTube) implement the same provider interface and register in `providerRegistry.js` without changing core controllers, history, or composer architecture.

---

## 2. Meta OAuth Flow & Token Security

1. **Authorization Initiation (`GET /api/oauth/meta/start`)**: Controlled independently by `META_OAUTH_ENABLED=true|false` (allows connecting real Meta accounts even when `PUBLISH_MODE=mock`). Requires active admin session, generates a 32-byte single-use `OAuthState` token stored in SQLite (`oauth_states`, 10-minute TTL), and redirects to `META_OAUTH_AUTHORIZE_URL` (default `https://www.facebook.com/v27.0/dialog/oauth`).
2. **Callback, Long-Lived Exchange & Account Discovery (`GET /api/oauth/meta/callback`)**:
   - Validates `state` atomically (`consumed_at IS NULL`, unexpired, matching `admin_session_id`). Replays and mismatches are rejected with `OAUTH_STATE_INVALID`.
   - Exchanges authorization `code` server-side via `GET META_TOKEN_EXCHANGE_URL` (default `https://graph.facebook.com/v27.0/oauth/access_token`) using `META_APP_ID` and `META_APP_SECRET`, then swaps the short-lived user token for a 60-day long-lived token via `GET /oauth/access_token?grant_type=fb_exchange_token` when supported.
   - Verifies granted permissions via `GET /me/permissions` when returned: logs granted/declined scope summary safely, allows missing optional scopes (such as `business_management`, requested by default for Business Portfolio asset access, or `pages_read_user_content`), and rejects missing genuinely required scopes with `403 OAUTH_MISSING_PERMISSIONS`.
   - Queries `/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name},connected_instagram_account{id,username,name}&limit=100` (with `paging.next` pagination) and falls back to `GET /me/businesses` (`owned_pages` / `client_pages`) when `/me/accounts` returns `0` Pages, logging HTTP status, Meta error code/message, Page count, and Instagram count without leaking credentials. Personal Instagram accounts are excluded.
3. **Encryption at Rest, Expiry & Invalidation Recovery (`cryptoService.js`, `metaAuthErrors.js`)**:
   - Tokens are encrypted using **AES-256-GCM** (`TOKEN_ENCRYPTION_KEY`, 32-byte key) with unique 12-byte IVs and 16-byte authentication tags stored in `encrypted_credentials`.
   - Facebook Page tokens obtained from a long-lived User token are persisted with `tokenExpiresAt: null` (non-expiring); otherwise `expires_in` is persisted as `tokenExpiresAt`.
   - Upstream Meta invalidation responses (`HTTP 401`, `error.code` `190` / `102`, or `OAuthException` subcodes `458`, `459`, `460`, `463`, `464`, `467`, `490` — even on `HTTP 400` or when `tokenExpiresAt` has not elapsed) transition the account immediately to `status = 'expired'` with reconnection instructions.
   - All tokens and app secrets are decrypted strictly in backend memory, registered with `secretRegistry`, and scrubbed from responses and logs by `redactor.js`.

### Required Meta Permissions Matrix (`DEFAULT_META_OAUTH_SCOPES`)

| Graph API Endpoint Used | Feature | Required Permission(s) |
| :--- | :--- | :--- |
| `GET /me/accounts` | Discover managed Facebook Pages & linked `instagram_business_account` | `pages_show_list`, `instagram_basic` |
| `GET /{page_id}?fields=id,name` | Verify Facebook Page connection | `pages_show_list`, `pages_read_engagement` |
| `POST /{page_id}/feed`, `POST /{page_id}/photos` | Publish Facebook Page text / image posts | `pages_manage_posts`, `pages_read_engagement` |
| `GET /{ig_user_id}?fields=id,username` | Verify Instagram Professional connection | `instagram_basic`, `pages_show_list`, `pages_read_engagement` |
| `POST /{ig_user_id}/media`, `POST /{ig_user_id}/media_publish` | Publish Instagram single-image posts | `instagram_basic`, `instagram_content_publish`, `pages_read_engagement` |

> **Note (`pages_read_user_content`)**: Audited and removed from `REQUIRED_META_OAUTH_SCOPES` and default `META_OAUTH_SCOPES` because Social Studio does not read Page visitor posts, reviews, mentions, or comments (`GET /{page_id}/feed` / `/{page_id}/tagged`).

---

## 3. Meta Permissions & App Review Requirements

- **Development / Standard Access**: Works in Mock Mode offline, or in Live Mode against accounts belonging to Meta App **Admins, Developers, and Testers**.
- **External Client Accounts (Production)**: Connecting and publishing to accounts owned by external clients requires:
  1. **Meta App Review** approval and **Advanced Access** for the Meta Graph API Page and Instagram reading/publishing permissions configured in `META_OAUTH_SCOPES`.
  2. Verified Business verification, public Privacy Policy URL, Data Deletion Callback URL, and HTTPS `META_REDIRECT_URI` in Meta App Settings.

---

## 4. Environment Variables (`backend/.env`)

Generate local secrets with `cd backend && npm run setup:keys` and copy `backend/.env.example` to `backend/.env`:

| Variable | Purpose |
| :--- | :--- |
| `PORT` / `FRONTEND_ORIGIN` | Backend port (`5000`) and allowed frontend origin (`http://localhost:5173`) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD_HASH` | Single-admin workspace credentials (`scrypt` salt:hash format) |
| `SESSION_SECRET` | Signs `HttpOnly`, `SameSite=Lax` admin session cookies |
| `TOKEN_ENCRYPTION_KEY` | 32-byte hex or base64 key for AES-256-GCM token encryption |
| `DATABASE_PATH` | SQLite file path (default `./data/social_manager.db`) |
| `PUBLISH_MODE` | `mock` (safe simulation) or `live` (Meta Graph API publishing) |
| `META_OAUTH_ENABLED` | `true` or `false` (default `false`); enables real Meta OAuth connection independently of `PUBLISH_MODE` |
| `META_API_BASE_URL` | Centralized Graph API base URL (`https://graph.facebook.com/v27.0`) |
| `META_APP_ID` / `META_APP_SECRET` | Meta Developer App credentials (server-only) |
| `META_REDIRECT_URI` | OAuth callback URL (`http://localhost:5000/api/oauth/meta/callback` in dev) |
| `META_OAUTH_AUTHORIZE_URL` / `META_TOKEN_EXCHANGE_URL` | Configured Meta App OAuth endpoints |
| `META_OAUTH_SCOPES` | Comma-separated approved Meta OAuth permissions |
| `IG_CONTAINER_POLL_INTERVAL_MS` / `IG_CONTAINER_POLL_TIMEOUT_MS` | Instagram container `status_code` poll interval (default `2000` ms) and bounded timeout (`60000` ms) |
| `PUBLISH_DEDUPE_WINDOW_MS` | Short-lived duplicate publish retry prevention window (default `5000` ms) |
| `SCHEDULER_POLL_INTERVAL_MS` | Background scheduler polling interval in milliseconds (`0`–`300000`, default `15000`) |
| `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS` | Max processing lock duration (`1000`–`3600000`, default `300000` ms) before stale lock recovery |
| `MEDIA_STORAGE_PROVIDER` | Media storage backend: `local` (default), `s3`, or `cloudinary` |
| `MEDIA_MAX_SIZE_MB` / `MEDIA_TEMP_TTL_HOURS` | Upload max size limit (default `8` MB) and stale temporary upload cleanup TTL (`24` h) |
| `MEDIA_LOCAL_DIR` / `MEDIA_PUBLIC_BASE_URL` | Private local upload folder (`./uploads/media`) and optional public HTTPS origin |
| `S3_*` / `CLOUDINARY_*` | Production HTTPS storage provider credentials & public CDN URL settings |

---

## 5. SQLite Database Schema (`backend/src/db/database.js`)

- `admin_sessions`: Active admin login sessions (`id`, `username`, `workspace_id`, `created_at`, `expires_at`).
- `oauth_states`: Single-use anti-CSRF state tokens (`state_token`, `admin_session_id`, `expires_at`, `consumed_at`).
- `connected_accounts`: Authorized Instagram Professional and Facebook Page records (`id`, `platform`, `external_account_id`, `account_type`, `display_name`, `username`, `status`, `is_mock`).
- `encrypted_credentials`: 1:1 server-only AES-256-GCM credential rows (`account_id`, `token_kind`, `ciphertext`, `iv`, `auth_tag`, `key_version`, `token_expires_at`). Deleted on soft-disconnect while retaining `connected_accounts` so history foreign keys stay valid.
- `publishing_history`: Read-only audit trail (`id`, `account_id`, `platform`, `account_label`, `post_type`, `caption`, `media_reference`, `media_id`, `mode`, `is_mock`, `status`, `creation_id`, `published_media_id`, `failed_stage`, `error_message`, `created_at`).
- `uploaded_media`: Uploaded media lifecycle metadata (`id`, `workspace_id`, `storage_provider`, `storage_key`, `stored_filename`, `original_filename`, `mime_type`, `byte_size`, `preview_url`, `public_url`, `is_public_https`, `status`, `created_at`, `updated_at`).
- `scheduled_posts`: Persistent future publish queue (`id`, `workspace_id`, `account_id`, `platform`, `account_label`, `post_type`, `caption`, `media_id`, `image_url`, `media_reference`, `scheduled_at`, `status`, `published_at`, `history_id`, `published_media_id`, `error_message`, `retry_count`, `max_retries`, `next_retry_at`, `created_at`, `updated_at`).
- `operation_logs`: Redacted diagnostic stage logs (`id`, `history_id`, `platform`, `mode`, `operation`, `method`, `endpoint`, `http_status`, `outcome`, `message`, `created_at`).

---

## 6. Direct Media File Upload & Provider Storage Architecture

### Upload API Contracts (Admin-Authenticated + CSRF Protected)
- `GET /api/media/config`: Returns client-safe upload limits (`maxSizeMb`, `maxSizeBytes`, `allowedFormats`, `storageProvider`, `isPublicHttpsConfigured`).
- `POST /api/media/upload`: Accepts `multipart/form-data` single field `file`. Enforces 4-layer server validation:
  1. File presence and configurable byte size limit (`MEDIA_MAX_SIZE_MB`, `400 FILE_TOO_LARGE`).
  2. File extension (`.jpg`, `.jpeg`, `.png`).
  3. Declared MIME type (`image/jpeg`, `image/jpg`, `image/png`).
  4. Binary magic-byte header verification (`FF D8 FF` JPEG, `89 50 4E 47 0D 0A 1A 0A` PNG) to reject spoofed files.
  - Stored strictly under server-generated `<uuid>.<ext>` keys (`storageKey` and filesystem paths are never returned to callers).
- `GET /api/media/:id/content`: Authenticated binary preview stream (`Cache-Control: private, max-age=300`, `X-Content-Type-Options: nosniff`) reading strictly via DB-looked-up `storageKey`.
- `DELETE /api/media/:id`: Immediately deletes `'temporary'` media when the user clicks Remove or Replace (`400 MEDIA_ALREADY_PUBLISHED` blocks deletion after publishing).
- `POST /api/posts/publish`: Accepts `{ accountId, mediaId, caption }` (default upload flow), `{ accountId, imageUrl, caption }` (secondary URL toggle), or `{ accountId, caption }` (Facebook Page text-only). Only one media source is allowed.

### Media Retention & Cleanup Lifecycle
- **Failed uploads / storage errors**: Cleaned up before propagating normalized `STORAGE_ERROR`.
- **Removed or replaced uploads**: Immediately deleted from storage and marked `'deleted'`.
- **Abandoned uploads**: Swept automatically on startup by `cleanupStaleTemporaryMedia()` after `MEDIA_TEMP_TTL_HOURS`.
- **Published media**: Marked `status = 'published'`, linked via `publishing_history.media_id`, and retained.

### Why Instagram Requires Publicly Accessible HTTPS Media URLs
- Meta's Instagram Content Publishing API (`POST /{ig_user_id}/media`) takes a public `image_url` parameter so Meta's servers can fetch the image asynchronously; it does not accept direct raw file uploads in that container step, and Meta servers cannot reach `http://localhost` or private LAN IPs.
- **Local Development (`MEDIA_STORAGE_PROVIDER=local`)**: Works out-of-the-box with Mock Mode and Live Facebook Page binary `source` uploads. Live Instagram uploads without a public HTTPS URL are blocked upfront with `400 PUBLIC_HTTPS_STORAGE_REQUIRED`.
- **Production HTTPS Storage**:
  - Set `MEDIA_STORAGE_PROVIDER=s3` with `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` (and optional `S3_ENDPOINT` for R2/MinIO).
  - Or set `MEDIA_STORAGE_PROVIDER=cloudinary` with `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and optional `CLOUDINARY_FOLDER`.

---

## 7. Real Post Scheduling & Publishing Calendar

- **APIs (`/api/scheduled-posts`)**: Admin-authenticated + CSRF-protected endpoints for creating (`POST /`), range/platform/account/status querying (`GET /`), inspecting details with history/logs (`GET /:id`), editing/rescheduling pending posts (`PATCH /:id`), cancelling pending posts (`POST /:id/cancel`), and manually retrying failed posts (`POST /:id/retry`).
- **Background Scheduler (`schedulerWorker.js`)**: Polls SQLite in the backend, claims due jobs atomically inside SQLite transactions, invokes the existing `publishService.publishToAccount` (preserving Instagram container polling, Facebook publishing, and token redaction), bounds transient retries with backoff, marks interrupted `processing` rows failed on restart, and recovers hung processing locks older than `SCHEDULER_PROCESSING_LOCK_TIMEOUT_MS`.
- **Publishing Calendar (`CalendarPage.jsx`)**: Displays scheduled posts in the browser's local timezone while storing timestamps canonically in UTC (`...Z`), with **Month**, **Week**, and **Day** views, navigation controls, filters, detail inspection, inline cancel confirmation, rescheduling, and retry actions.

---

## 8. Testing

- **Backend suite**: `cd backend && npm test` (runs `cryptoAndAuth.test.js`, `providers.test.js`, `history.test.js`, `publish.test.js`, `validators.test.js`, `resetPassword.test.js`, `mediaUpload.test.js`, and `scheduledPosts.test.js` using `node --test`).
- **Frontend validation & build**: `cd frontend && node --test tests/*.test.js && npm run build` (runs `validators.test.js`, `mediaUploadUi.test.js`, and `calendarUtils.test.js`, plus Vite production build).
