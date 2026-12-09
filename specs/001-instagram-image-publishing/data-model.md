# Data Model: Instagram Single Image Content Publishing Demo

**Feature**: `001-instagram-image-publishing`  
**Date**: 2026-12-09  
**Persistence**: None (all entities are transient in memory or server-environment-backed per V1 no-database constraint).

---

## 1. Entities & Attributes

### 1.1 `PublishingConfiguration` (Server Environment State)
Represents server-side configuration loaded at backend startup (`backend/src/config/env.js`). Never serialized in full to the client.

| Field | Type | Required | Description / Rules |
| :--- | :--- | :--- | :--- |
| `publishMode` | `"mock" \| "live"` | Yes | Controlled via server `PUBLISH_MODE` env var (defaults safely to `"mock"` if unset, or fails fast on invalid value). |
| `metaApiBaseUrl` | `string` | Live mode | Centralized Graph API base URL (`https://graph.facebook.com/v27.0`). |
| `igUserId` | `string` | Live mode | Target Instagram Professional account ID configured on the server (`IG_USER_ID`). |
| `metaAccessToken` | `string` | Live mode | Backend-managed Page/Instagram Access Token (`META_ACCESS_TOKEN`); strictly server-only, never returned or logged. |
| `requestTimeoutMs` | `number` | Yes | Upstream Meta HTTP timeout (default `20000` ms). |

---

### 1.2 `AccountSummary` (API Response DTO)
Non-sensitive account and mode status returned to the frontend by `GET /api/account`.

| Field | Type | Description |
| :--- | :--- | :--- |
| `mode` | `"mock" \| "live"` | Active server operating mode (`PUBLISH_MODE`). |
| `ready` | `boolean` | `true` if `mock` mode is active or `live` account lookup succeeded; `false` if live credentials/lookup failed. |
| `account` | `{ igUserId: string, username: string } \| null` | Target Instagram account ID and `@username` (live-fetched in `live` mode; simulated in `mock` mode; `null` on lookup failure). |
| `warning` | `string \| null` | Sanitized notice if live account lookup failed or credentials are missing. |

---

### 1.3 `PublishingRequest` (Inbound Payload)
User-submitted payload sent to `POST /api/posts/publish`.

| Field | Type | Required | Validation Rules |
| :--- | :--- | :--- | :--- |
| `imageUrl` | `string` | Yes | Trimmed non-empty string; valid `URL` with `http:` or `https:` protocol; no embedded `username:password@` credentials; rejects `file:`, `javascript:`, `data:`. |
| `caption` | `string` | No | Optional (`""` allowed if omitted); trimmed/validated length `0..2200` characters. |

---

### 1.4 `PublishingResult` (Outbound Response DTO)
Outcome returned by `POST /api/posts/publish`.

| Field | Type | Description |
| :--- | :--- | :--- |
| `mode` | `"mock" \| "live"` | Explicitly indicates whether the publish executed against Meta (`live`) or was simulated (`mock`). |
| `isMock` | `boolean` | `true` when `mode === "mock"`, `false` when `mode === "live"` (prevents mock outputs from being mistaken for live posts). |
| `published` | `boolean` | `true` **only** when Stage 2 (`media_publish`) succeeded and returned a media ID. |
| `publishedMediaId` | `string \| null` | Returned Instagram media ID (live) or clearly prefixed simulated ID (e.g., `mock_media_<timestamp>`) when `published === true`; otherwise `null`. |
| `creationId` | `string \| null` | Stage 1 container ID (`creation_id` or `mock_creation_<timestamp>`) if Stage 1 succeeded. |
| `failedStage` | `"validation" \| "config" \| "create_container" \| "publish_container" \| null` | Identifies which stage failed when `published === false`. |

---

### 1.5 `OperationLogEntry` (Transient Session Record)
In-memory diagnostic log entry stored in a bounded backend list (max 100 entries) and returned to the frontend.

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Unique transient entry ID (e.g., UUID or monotonic timestamp ID). |
| `timestamp` | `string` | ISO-8601 UTC timestamp. |
| `mode` | `"mock" \| "live"` | Operating mode when the operation ran. |
| `operation` | `string` | Human-readable stage name (e.g., `"Fetch Account Info"`, `"Create Media Container"`, `"Publish Media Container"`). |
| `method` | `"GET" \| "POST"` | HTTP method used for the operation. |
| `endpoint` | `string` | Sanitized path pattern only (e.g., `/{ig_user_id}/media`), never query strings or tokens. |
| `httpStatus` | `number` | Response status code (upstream Meta HTTP status, `200` for mock success, or `504` on timeout). |
| `outcome` | `"success" \| "error"` | Stage execution outcome. |
| `message` | `string` | Sanitized summary message (redacted via `redactor.js`). |

---

## 2. Publishing State Transitions

```text
[Idle / Ready]
   |
   | User clicks Publish
   v
[Client Validation] --(invalid URL/caption)--> [Validation Error] (no API call)
   |
   | POST /api/posts/publish
   v
[Server Auth & Input Validation] --(invalid/missing config)--> [Failed: validation/config]
   |
   +-- if PUBLISH_MODE=mock --> [Simulated Stage 1 & 2] --> [Success (isMock: true)]
   |
   +-- if PUBLISH_MODE=live -->
         |
         v
   [Stage 1: POST /{ig_user_id}/media] --(error/timeout)--> [Failed: create_container]
         |
         | (creation_id returned)
         v
   [Stage 2: POST /{ig_user_id}/media_publish] --(error/timeout)--> [Failed: publish_container]
         |
         | (publishedMediaId returned)
         v
   [Success (published: true, isMock: false)]
```
