# Data Model & Persistence Schema: Multi-Platform Social Media Management

**Feature**: `002-multi-platform-social-management`  
**Date**: 2026-12-09  
**Persistence Engine**: SQLite (`better-sqlite3`, stored locally via `DATABASE_PATH`, e.g., `backend/data/social_manager.db`, gitignored)

---

## 1. Relational Schema Overview

```text
admin_sessions (1) ---- (0..N) oauth_states
connected_accounts (1) ---- (1) encrypted_credentials
connected_accounts (1) ---- (0..N) publishing_history
publishing_history (0..1) ---- (0..N) operation_logs
```

---

## 2. Entities, Columns & Validation Rules

### 2.1 `AdminSession` (`admin_sessions`)
Represents an authenticated single-admin session protecting the shared workspace.

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | Primary Key (UUID) | Session identifier bound to HMAC-signed `HttpOnly` cookie |
| `username` | `TEXT` | `NOT NULL` | Authenticated admin username (`ADMIN_USERNAME`) |
| `workspaceId` | `TEXT` | `NOT NULL`, default `'default'` | Shared agency workspace identifier |
| `createdAt` | `TEXT` | `NOT NULL` (ISO-8601) | Session creation timestamp |
| `expiresAt` | `TEXT` | `NOT NULL` (ISO-8601) | Session expiration timestamp |

---

### 2.2 `OAuthState` (`oauth_states`)
Single-use anti-CSRF state token generated before redirecting to Meta OAuth.

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `stateToken` | `TEXT` | Primary Key (32-byte hex) | Cryptographically random single-use CSRF token |
| `adminSessionId` | `TEXT` | `NOT NULL`, FK → `admin_sessions.id` (`ON DELETE CASCADE`) | Ties OAuth callback strictly to initiating admin session |
| `providerScope` | `TEXT` | `NOT NULL` (`"meta"`) | Target OAuth provider family |
| `redirectAfter` | `TEXT` | `NOT NULL`, default `"/accounts"` | Safe internal frontend path (allowlisted) |
| `createdAt` | `TEXT` | `NOT NULL` | Creation timestamp |
| `expiresAt` | `TEXT` | `NOT NULL` | Short TTL (10 minutes from creation) |
| `consumedAt` | `TEXT` | Nullable | Populated atomically on callback to prevent replay |

---

### 2.3 `ConnectedAccount` (`connected_accounts`)
Represents an authorized Instagram Professional account or Facebook Page.

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | Primary Key (UUID) | Internal account record ID |
| `workspaceId` | `TEXT` | `NOT NULL`, default `'default'` | Workspace ownership scope |
| `platform` | `TEXT` | `NOT NULL`, enum `("instagram", "facebook_page")` | Registered provider key |
| `externalAccountId` | `TEXT` | `NOT NULL` | Meta IG User ID or Facebook Page ID (`UNIQUE(workspaceId, platform, externalAccountId)`) |
| `accountType` | `TEXT` | `NOT NULL`, enum `("business", "creator", "page", "mock")` | Verified account classification (personal IG accounts rejected) |
| `displayName` | `TEXT` | `NOT NULL`, length `1..200` | Account or Page display name |
| `username` | `TEXT` | Nullable, length `0..100` | `@username` (for Instagram) or Page handle/slug |
| `status` | `TEXT` | `NOT NULL`, enum `("active", "expired", "error", "disconnected")` | Current connection health state |
| `isMock` | `INTEGER` (`0 \| 1`) | `NOT NULL`, default `0` | `1` for simulated mock accounts, `0` for live OAuth accounts |
| `grantedScopes` | `TEXT` | `NOT NULL` (JSON array string) | Summary list of granted permission names |
| `lastError` | `TEXT` | Nullable | Sanitized last connection/token error message |
| `connectedAt` | `TEXT` | `NOT NULL` | Initial connection timestamp |
| `updatedAt` | `TEXT` | `NOT NULL` | Last update/refresh timestamp |

---

### 2.4 `EncryptedCredential` (`encrypted_credentials`)
Server-only AES-256-GCM encrypted token storage. **Never joined into frontend DTOs or logged.**

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `accountId` | `TEXT` | Primary Key, FK → `connected_accounts.id` (`ON DELETE CASCADE`) | 1:1 link to `ConnectedAccount` |
| `tokenKind` | `TEXT` | `NOT NULL`, enum `("instagram_token", "facebook_page_token", "mock_token")` | Prevents cross-platform token confusion |
| `ciphertext` | `TEXT` | `NOT NULL` (Base64) | AES-256-GCM encrypted access token |
| `iv` | `TEXT` | `NOT NULL` (Base64, 12 bytes) | Unique per-encryption initialization vector |
| `authTag` | `TEXT` | `NOT NULL` (Base64, 16 bytes) | GCM integrity authentication tag |
| `keyVersion` | `INTEGER` | `NOT NULL`, default `1` | Encryption key rotation version |
| `tokenExpiresAt` | `TEXT` | Nullable (ISO-8601) | Known token expiration timestamp (`null` for non-expiring Page tokens) |
| `updatedAt` | `TEXT` | `NOT NULL` | Last encryption update timestamp |

---

### 2.5 `PostSubmission` (Inbound API Request / Multipart Payload)
Validated per selected `ConnectedAccount.platform` capabilities before publishing.

| Field | Type | Required | Platform Validation Rules |
| :--- | :--- | :--- | :--- |
| `accountId` | `TEXT` | Yes | Must resolve to an owned `ConnectedAccount` with `status === "active"` |
| `caption` | `string` | Conditional | `instagram`: optional (`0..2200` chars). `facebook_page`: required when no `imageUrl`/`imageFile` is provided (`1..63206` chars; optional when image attached) |
| `imageUrl` | `string` | Conditional | `instagram`: **required** valid `http:`/`https:` URL without embedded credentials. `facebook_page`: optional valid `http:`/`https:` URL (mutually exclusive with `imageFile`) |
| `imageFile` | `Buffer` | Conditional | `instagram`: **rejected** (`supportsImageUpload: false`). `facebook_page`: optional multipart image (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, `<= 10 MB`) |

---

### 2.6 `PublishingHistoryRecord` (`publishing_history`)
Read-only persistent audit record of every publish attempt (`FR-009`, `FR-010`).

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | Primary Key (UUID) | History record ID |
| `workspaceId` | `TEXT` | `NOT NULL`, default `'default'` | Workspace ownership scope |
| `accountId` | `TEXT` | `NOT NULL`, FK → `connected_accounts.id` | Target connected account reference |
| `platform` | `TEXT` | `NOT NULL` | Denormalized platform snapshot (`"instagram" \| "facebook_page"`) |
| `accountLabel` | `TEXT` | `NOT NULL` | Snapshot of account name / `@username` at publish time |
| `postType` | `TEXT` | `NOT NULL`, enum `("image_url", "image_upload", "text")` | Published content format |
| `caption` | `TEXT` | `NOT NULL`, default `""` | Submitted post caption/message |
| `mediaReference` | `TEXT` | Nullable | Submitted `imageUrl` or uploaded filename (e.g., `upload:photo.jpg`) |
| `mode` | `TEXT` | `NOT NULL`, enum `("mock", "live")` | Execution mode snapshot |
| `isMock` | `INTEGER` (`0 \| 1`) | `NOT NULL` | `1` when simulated in Mock Mode, `0` when live |
| `status` | `TEXT` | `NOT NULL`, enum `("success", "failed")` | Final outcome (`"success"` only when provider confirms publish) |
| `creationId` | `TEXT` | Nullable | Stage 1 container ID (for Instagram two-stage flow) |
| `publishedMediaId` | `TEXT` | Nullable | Returned platform post/media ID when `status === "success"` |
| `failedStage` | `TEXT` | Nullable | `"validation" \| "auth" \| "create_container" \| "publish_container" \| "provider_publish" \| null` |
| `errorMessage` | `TEXT` | Nullable | Sanitized human-readable failure summary |
| `createdAt` | `TEXT` | `NOT NULL` (ISO-8601) | Publish attempt timestamp |

---

### 2.7 `OperationLogEntry` (`operation_logs`)
Sanitized diagnostic stage log persisted (and queryable by `historyId` or recent session view).

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | Primary Key (UUID) | Log entry ID |
| `historyId` | `TEXT` | Nullable, FK → `publishing_history.id` (`ON DELETE SET NULL`) | Links stage logs to post detail views |
| `platform` | `TEXT` | `NOT NULL` | `"instagram" \| "facebook_page" \| "oauth" \| "system"` |
| `mode` | `TEXT` | `NOT NULL`, enum `("mock", "live")` | Operating mode |
| `operation` | `TEXT` | `NOT NULL` | Human-readable stage name |
| `method` | `TEXT` | `NOT NULL` | `"GET" \| "POST" \| "DELETE"` |
| `endpoint` | `TEXT` | `NOT NULL` | Masked path only (no query tokens) |
| `httpStatus` | `INTEGER` | `NOT NULL` | HTTP response status (`504` on timeout) |
| `outcome` | `TEXT` | `NOT NULL`, enum `("success", "error")` | Stage outcome |
| `message` | `TEXT` | `NOT NULL` | Redacted summary message |
| `createdAt` | `TEXT` | `NOT NULL` | Timestamp |

---

## 3. Connected Account & Publishing State Transitions

```text
[Disconnected / None]
   |-- OAuth Connect (or Mock Connect) --> [active]
   |
[active]
   |-- Upstream 401 / OAuthException token expired --> [expired] (publish blocked)
   |-- Upstream permission / API error             --> [error]
   |-- User clicks Disconnect                      --> [disconnected] (credentials deleted/cleared)
   |
[expired | error | disconnected]
   |-- Re-authorize via OAuth ---------------------> [active]
```
