# API Contracts: Instagram Single Image Content Publishing Demo

**Feature**: `001-instagram-image-publishing`  
**Date**: 2026-12-09  
**References**: [spec.md](../spec.md), [data-model.md](../data-model.md)

---

## 1. Standard Backend Response Envelope

All internal Express API routes (`/api/*`) return JSON using a consistent envelope:

- **Success**: `{ "success": true, "data": { ... }, "logs": [ ... ] }` (`logs` included on operation routes)
- **Error**: `{ "success": false, "error": { "code": "<ERROR_CODE>", "message": "<READABLE_MESSAGE>", "httpStatus": <number>, "failedStage": "<optional_stage>" }, "logs": [ ... ] }`

**Security Invariant**: No response body, header, or `logs` item may ever include `META_ACCESS_TOKEN`, `META_APP_SECRET`, `access_token`, or raw upstream authorization headers.

---

## 2. Internal Backend Endpoints (Frontend ↔ Express)

### 2.1 `GET /api/health`
- **Purpose**: Service liveness and active mode indicator (non-sensitive).
- **Response (`200 OK`)**:
  - `data`: `{ status: "ok", mode: "mock" | "live", timestamp: "<ISO-8601>" }`

### 2.2 `GET /api/account`
- **Purpose**: Fulfills `FR-009` by returning non-sensitive target Instagram account details (`igUserId`, `username`) and active mode on dashboard load.
- **Behavior**:
  - **Mock mode**: Returns `200` with `{ mode: "mock", ready: true, account: { igUserId: "mock_ig_user_17841400000000000", username: "mock_demo_account" }, warning: null }` and appends a sanitized `"Fetch Account Info"` mock log entry.
  - **Live mode**: Checks `IG_USER_ID` and `META_ACCESS_TOKEN` presence; calls Meta Graph API (`https://graph.facebook.com/v27.0`) to retrieve account `id` and `username`; appends a sanitized `"Fetch Account Info"` log entry.
- **Success Response (`200 OK`)**:
  - `data`: `AccountSummary` (`mode`, `ready`, `account`, `warning`)
  - `logs`: `[OperationLogEntry]`
- **Error / Degraded Responses**:
  - Missing live server config (`500` or `200` with `ready: false`, `account: null`, `warning: "Live Instagram credentials are not configured on the server."`)
  - Upstream account lookup error (`502` or `401`/`403` normalized with `ready: false`, `account: null`, sanitized `warning`, plus error log entry).

### 2.3 `POST /api/posts/publish`
- **Purpose**: Fulfills `FR-001`–`FR-008` by validating a single-image post request and executing either mock or two-stage live publishing.
- **Request Body**: `{ "imageUrl": "<string>", "caption": "<string>" }`
- **Validation Error (`400 Bad Request`)**:
  - `error.code`: `"VALIDATION_ERROR"`, `failedStage`: `"validation"`
  - Returned immediately before any Meta API call when `imageUrl` is empty, malformed, uses a disallowed scheme, or `caption` exceeds 2,200 characters.
- **Configuration Error (`500 Internal Server Error`)**:
  - `error.code`: `"CONFIG_ERROR"`, `failedStage`: `"config"`
  - Returned when `PUBLISH_MODE=live` and `META_ACCESS_TOKEN` or `IG_USER_ID` is missing.
- **Mock Mode Success (`200 OK`)**:
  - `data`: `{ mode: "mock", isMock: true, published: true, creationId: "mock_creation_<ts>", publishedMediaId: "mock_media_<ts>" }`
  - `logs`: Two `OperationLogEntry` records (`"Create Media Container (Mock)"`, `"Publish Media Container (Mock)"`).
- **Live Mode Success (`200 OK`)**:
  - Executes Stage 1 (`POST /{ig_user_id}/media`) → receives `creation_id`.
  - Executes Stage 2 (`POST /{ig_user_id}/media_publish`) → receives published media `id`.
  - `data`: `{ mode: "live", isMock: false, published: true, creationId: "<id>", publishedMediaId: "<id>" }`
  - `logs`: Two `OperationLogEntry` records (`"Create Media Container"`, `"Publish Media Container"`).
- **Live Mode Stage Failures**:
  - **Stage 1 failure (`502 Bad Gateway` / `504 Gateway Timeout`)**: `error.code`: `"MEDIA_CREATE_FAILED"`, `failedStage`: `"create_container"`, `logs`: `[Stage 1 Error Log]`. Stage 2 is not called.
  - **Stage 2 failure (`502 Bad Gateway` / `504 Gateway Timeout`)**: `error.code`: `"MEDIA_PUBLISH_FAILED"`, `failedStage`: `"publish_container"`, `data` or `error` notes `creationId` was created while final publish failed, `logs`: `[Stage 1 Success Log, Stage 2 Error Log]`.

### 2.4 `GET /api/logs`
- **Purpose**: Returns all transient in-session `OperationLogEntry` items (newest-first or chronological order, clearly defined).
- **Response (`200 OK`)**: `data: { logs: OperationLogEntry[] }`

### 2.5 `DELETE /api/logs`
- **Purpose**: Clears transient in-memory operation logs for the current session.
- **Response (`200 OK`)**: `data: { cleared: true }`

---

## 3. External Meta API Contract (Backend → Meta)

- **Centralized Base URL**: `https://graph.facebook.com/v27.0` (configured via `META_API_BASE_URL`).
- **Authentication Transport**: Backend injects `META_ACCESS_TOKEN` on server-to-server requests only; token is never exposed to frontend or logged.
- **Confirmed Publishing Endpoints**:
  1. **Create Media Container**: `POST /{ig_user_id}/media`
     - Inputs: `image_url`, `caption`
     - Output: `id` (the `creation_id`)
  2. **Publish Media Container**: `POST /{ig_user_id}/media_publish`
     - Inputs: `creation_id`
     - Output: `id` (the published Instagram media ID)
- **Account Info Lookup Endpoint (Verification Gate Before Live Lookup Implementation)**:
  - Uses `IG_USER_ID` and `META_ACCESS_TOKEN` against `https://graph.facebook.com/v27.0` to read account `id` and `username`. Exact node query fields/compatibility with the developer's tested token must be confirmed before executing live account-lookup tests.
