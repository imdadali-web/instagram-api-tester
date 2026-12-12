# Multi-Platform Social Media Management (Social Studio)

A multi-platform social media management dashboard upgraded incrementally from the V1 Instagram Single Image Publishing Demo. Supports connecting multiple **Instagram Professional** (Business/Creator) accounts and **Facebook Pages** via official Meta OAuth, encrypted token storage at rest, platform-specific post composition, persistent read-only publishing history, and **Mock Mode** for safe offline testing.

## Core Capabilities

- **Provider-Based Backend**: Isolated `instagram` (two-stage `media` → `media_publish`) and `facebook_page` (`text`, `imageUrl`, multipart upload) providers under `backend/src/providers/`, extensible to future platforms.
- **Direct Media File Upload & Provider Storage**: Drag-and-drop and file-picker JPEG/JPG/PNG uploads with binary magic-byte validation, authenticated private previews, temporary-upload cleanup, optional secondary external Image URL toggle, local storage for dev/Mock Mode, and S3/Cloudinary HTTPS providers for production Live Instagram publishing.
- **Single-Admin Workspace Auth**: Protected by `HttpOnly` signed session cookies, `scrypt` password verification, and CSRF protections.
- **Meta OAuth & Encrypted Storage**: Anti-CSRF `OAuthState` validation, AES-256-GCM encrypted tokens in SQLite (`better-sqlite3`), soft-disconnect credential deletion, and proactive expiry checks.
- **Real Post Scheduling & Publishing Calendar**: Persistent SQLite-backed future scheduling in UTC, server-side background scheduler with atomic claiming, crash recovery, bounded retries, Monthly/Weekly/Daily calendar views in local timezone, platform/account/status filters, rescheduling, and cancellation.
- **SaaS Dashboard UI**: Responsive sidebar navigation across **Overview**, **Connected Accounts**, **Create Post**, **Publishing Calendar**, and **Publishing History** (read-only details + sanitized operation logs).
- **Preserved Mock Mode & V1 Tests**: Full multi-account and multi-platform simulation when `PUBLISH_MODE=mock`.

## Out of Scope

- Analytics/engagement reporting, AI caption generation, paid ads, personal Instagram publishing, and editing/deleting already-published posts.

## Local Setup & Running

### 1. Backend (`backend/`)

1. Generate development secrets:
   - `cd backend`
   - `npm run setup:keys`
2. Copy `backend/.env.example` to `backend/.env` (never commit `.env`) and paste the generated `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, and `ADMIN_PASSWORD_HASH`.
3. Choose media storage provider:
   - **Local Dev / Mock Mode (default)**: `MEDIA_STORAGE_PROVIDER=local` stores uploads privately in `MEDIA_LOCAL_DIR` (`./uploads/media`) and works with Mock Mode and Facebook Page binary uploads.
   - **Production Live Instagram Publishing**: Configure `MEDIA_STORAGE_PROVIDER=s3` (`S3_*`) or `MEDIA_STORAGE_PROVIDER=cloudinary` (`CLOUDINARY_*`) so uploaded images receive publicly reachable `https://` URLs required by Meta's Instagram API.
4. Choose OAuth & publishing modes:
   - **Mock Mode (default)**: `PUBLISH_MODE=mock` — blocks real Meta publishing and simulates posts locally. Set `META_OAUTH_ENABLED=true` if you want to connect real Meta accounts via OAuth while still keeping publishing in safe Mock Mode.
   - **Live Publishing Mode**: `PUBLISH_MODE=live` and `META_OAUTH_ENABLED=true` — configure `META_API_BASE_URL`, `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `META_OAUTH_AUTHORIZE_URL`, `META_TOKEN_EXCHANGE_URL`, and `META_OAUTH_SCOPES`. *(External client accounts require Meta App Review & Advanced Access.)*
4. Run backend:
   - `npm run dev` (or `npm start`) — listens on port `5000`
   - Run automated tests: `npm test`

### 2. Frontend (`frontend/`)

1. Start dev server:
   - `cd frontend`
   - `npm run dev` — opens at `http://localhost:5173` (proxies `/api/*` to `http://localhost:5000`)
   - Run validator tests & build: `node --test tests/*.test.js && npm run build`

## Documentation

- Architecture, OAuth, DB Schema & App Review Guide: [`docs/multi-platform-architecture.md`](docs/multi-platform-architecture.md)
- V1 SRS (Preserved): [`docs/instagram-api-tester/SRS.md`](docs/instagram-api-tester/SRS.md)
- Feature Specs & Plans:
  - Multi-Platform Social Management: [`specs/002-multi-platform-social-management/spec.md`](specs/002-multi-platform-social-management/spec.md), [`specs/002-multi-platform-social-management/quickstart.md`](specs/002-multi-platform-social-management/quickstart.md)
  - Direct Media Upload: [`specs/003-direct-media-upload/spec.md`](specs/003-direct-media-upload/spec.md)
  - Real Post Scheduling & Publishing Calendar: [`specs/004-post-scheduling-calendar/spec.md`](specs/004-post-scheduling-calendar/spec.md)
