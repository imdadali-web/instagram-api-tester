# API Contracts & Meta Platform Dependencies: Multi-Platform Social Media Management

**Feature**: `002-multi-platform-social-management`  
**Date**: 2026-12-09  
**References**: [spec.md](../spec.md), [data-model.md](../data-model.md), [research.md](../research.md)

---

## 1. Standard Backend Envelope & Security Headers

All internal Express routes (`/api/*`) return JSON using:
- **Success**: `{ "success": true, "data": { ... }, "logs": [ ... ] }`
- **Error**: `{ "success": false, "error": { "code": "<CODE>", "message": "<READABLE_MSG>", "httpStatus": <int>, "failedStage": "<optional>" }, "logs": [ ... ] }`

**Auth & CSRF Invariants**:
- All workspace routes require a valid `HttpOnly` signed `admin_session` cookie (`401 UNAUTHENTICATED` otherwise).
- All `POST` / `DELETE` routes validate `Origin`/`Referer` allowlist + `X-Requested-With` header (except Meta's `GET /api/oauth/meta/callback`, which validates single-use `oauth_states`).
- Access tokens and `TOKEN_ENCRYPTION_KEY` / `META_APP_SECRET` are never serialized to responses or logs.

---

## 2. Internal Express API Contracts

### 2.1 Admin Authentication (`POST /api/auth/*`, `GET /api/auth/session`)
- **`POST /api/auth/login`**:
  - Body: `{ username, password }`
  - Success (`200`): Sets signed `HttpOnly`, `SameSite=Lax` cookie; returns `{ authenticated: true, username, mode }`.
  - Failure (`401`): Invalid credentials.
- **`POST /api/auth/logout`** *(Auth required)*:
  - Deletes `admin_sessions` row, clears cookie, returns `{ authenticated: false }`.
- **`GET /api/auth/session`**:
  - Returns `{ authenticated: boolean, username: string | null, mode: "mock" | "live" }`.

### 2.2 Health & Overview (`GET /api/health`, `GET /api/overview`)
- **`GET /api/health`** *(Public)*: Returns `{ status: "ok", mode, timestamp }`.
- **`GET /api/overview`** *(Auth required)*: Returns `{ mode, accountStats: { total, active, expiredOrError, byPlatform }, recentHistory: PublishingHistoryRecord[], providers: ProviderMetadata[] }`.

### 2.3 Meta OAuth & Account Connection (`/api/oauth/*`)
- **`GET /api/oauth/meta/start`** *(Auth required)*:
  - Generates single-use `OAuthState` (`stateToken`), stores in SQLite (`oauth_states`), and redirects (`302`) to Meta's configured OAuth dialog URL (`META_OAUTH_AUTHORIZE_URL`) with `client_id`, `redirect_uri`, `state`, and configured scopes.
- **`GET /api/oauth/meta/callback`** *(Admin session + `OAuthState` required)*:
  - Validates `state` (`consumedAt IS NULL`, unexpired, matches active `adminSessionId`). Rejects invalid/replayed state (`302` redirect to `/accounts?oauth=error&reason=invalid_state`).
  - Exchanges `code` server-side for token(s), discovers authorized Facebook Pages and linked Instagram Professional accounts (`business` / `creator` only; excludes personal IG accounts), encrypts each token with AES-256-GCM, upserts `connected_accounts` + `encrypted_credentials`, logs sanitized OAuth events, and redirects (`302`) to `/accounts?oauth=connected&count=<n>`.
- **`POST /api/oauth/mock/connect`** *(Auth required; allowed only when `PUBLISH_MODE=mock`)*:
  - Body: `{ platform: "instagram" | "facebook_page", displayName?, username? }`
  - Creates a simulated active `ConnectedAccount` (`isMock: true`) + encrypted mock credential so Mock Mode covers full multi-account workflows without live Meta calls.

### 2.4 Connected Accounts & Providers (`/api/providers`, `/api/accounts/*`)
- **`GET /api/providers`** *(Auth required)*: Returns registered provider metadata & capabilities (`instagram`, `facebook_page`) so the Create Post UI adapts dynamically.
- **`GET /api/accounts`** *(Auth required)*: Lists all owned `ConnectedAccount` records (never returning credentials), optional `?platform=` or `?status=` filters.
- **`GET /api/accounts/:id/verify`** *(Auth required)*: Checks live token/account status via the account's registered provider (`checkConnection`) and updates `status` (`active` / `expired` / `error`).
- **`POST /api/accounts/:id/disconnect`** *(Auth required)*: Best-effort provider revocation/cleanup, deletes `encrypted_credentials` row, sets account `status = "disconnected"`, appends sanitized log entry.

### 2.5 Publishing (`/api/posts/publish`)
- **`POST /api/posts/publish`** *(Auth required)*:
  - Accepts `application/json` (`{ accountId, caption, imageUrl }`) OR `multipart/form-data` (`accountId`, `caption`, optional `imageUrl`, optional `imageFile` when provider supports upload).
  - Execution pipeline:
    1. Verify `accountId` belongs to workspace and `status === "active"` (rejects `403` / `400` otherwise).
    2. Look up `provider = providerRegistry.get(account.platform)`.
    3. Run `provider.validatePost(payload)` (returns `400 VALIDATION_ERROR` before external calls).
    4. Decrypt `EncryptedCredential` strictly inside backend memory (in `live` mode) and execute `provider.publishPost(...)`.
    5. On auth/token error from Meta (`401`/`190`), mark `connected_accounts.status = "expired"` cleanly.
    6. Persist `PublishingHistoryRecord` (`success` or `failed`) + linked `OperationLogEntry` rows.
    7. Return `{ historyRecord, result: { published, publishedMediaId, creationId, isMock, mode }, logs }`.

### 2.6 Publishing History & Logs (`/api/history/*`, `/api/logs`)
- **`GET /api/history`** *(Auth required)*: Paginated/filtered list (`?platform=`, `?accountId=`, `?status=`, `?limit=`, `?offset=`) of `PublishingHistoryRecord` entries (read-only).
- **`GET /api/history/:id`** *(Auth required)*: Single `PublishingHistoryRecord` plus linked sanitized `OperationLogEntry` list (read-only; no edit/delete endpoints).
- **`GET /api/logs`** / **`DELETE /api/logs`** *(Auth required)*: View or clear diagnostic `OperationLogEntry` view.
- **V1 Compatibility Note**: Preserved `GET /api/health` and V1 `instagramService` two-stage unit/integration behavior remain supported via `instagramProvider` and V1 compatibility routes/tests where applicable.

---

## 3. External Meta Platform Contract & App Review Dependencies

### 3.1 Provider API Operations (Server-to-Server, Centralized `META_API_BASE_URL` = `https://graph.facebook.com/v27.0`)
- **Instagram Professional Provider (`instagram`)**:
  - Account Check: `GET /{ig_user_id}?fields=id,username`
  - Stage 1 Create Container: `POST /{ig_user_id}/media` (`image_url`, optional `caption`) → `creation_id`
  - Stage 2 Publish Container: `POST /{ig_user_id}/media_publish` (`creation_id`) → published media ID
- **Facebook Page Provider (`facebook_page`)**:
  - Page Check: `GET /{page_id}?fields=id,name`
  - Text-Only Post: `POST /{page_id}/feed` (`message`) → post ID
  - Image URL Post: `POST /{page_id}/photos` (`url`, optional `caption`) → post/photo ID
  - Direct Image Upload Post: `POST /{page_id}/photos` (multipart `source`, optional `caption`) → post/photo ID
- **Meta OAuth & Discovery**:
  - Uses configured Meta App OAuth authorization/token exchange endpoints (`META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`), followed by authorized Page & linked `instagram_business_account` discovery; exact configured URLs and scopes must match the Meta App Dashboard configuration.

### 3.2 Meta App Review & Advanced Access Matrix (Critical External Dependency)

| Capability | Development / Standard Access | Production / External Client Accounts |
| :--- | :--- | :--- |
| Mock Mode (`PUBLISH_MODE=mock`) | Works offline with zero Meta credentials | Works offline with zero Meta credentials |
| Connecting & publishing to App Admin / Tester / Developer accounts | Supported with Standard Access in Dev or Live mode (test roles) | N/A |
| Connecting & publishing to **external client** Instagram Professional accounts & Facebook Pages | **Blocked** without App Review | Requires **Meta App Review** approval + **Advanced Access** for the Page and Instagram publishing/reading scopes configured in the Meta App, plus verified Business/Privacy Policy/Data Deletion URLs and HTTPS Redirect URIs |
