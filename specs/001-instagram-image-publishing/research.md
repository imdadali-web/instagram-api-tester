# Technical Research: Instagram Single Image Content Publishing Demo

**Feature**: `001-instagram-image-publishing`  
**Date**: 2026-12-09  
**Inputs**: [spec.md](file:///c:/SDD/instagram-api-tester/instagram-api-tester/specs/001-instagram-image-publishing/spec.md), [constitution.md](file:///c:/SDD/instagram-api-tester/instagram-api-tester/.specify/memory/constitution.md), [SRS.md](file:///c:/SDD/instagram-api-tester/instagram-api-tester/docs/instagram-api-tester/SRS.md)

---

## 1. Publishing Mode & Server-Managed Credentials

- **Decision**: Support two explicit server-configured operating modes controlled strictly by a backend environment variable (`PUBLISH_MODE=mock` or `PUBLISH_MODE=live`), with backend-managed credentials (`META_ACCESS_TOKEN`, `IG_USER_ID`, `META_API_BASE_URL`) stored exclusively in `backend/.env` and never transmitted to or configurable from the browser.
- **Rationale**: Satisfies `FR-005`, `FR-007`, `FR-009`, and Constitution Principles 1, 2, and 4 (`Simplicity First`, `Security by Design`, `Reliability and Error Handling`). Keeping mode selection server-side guarantees mock results cannot be confused with live publishing and prevents clients from toggling live mode without authorized server configuration.
- **Alternatives Considered**:
  - *Runtime OAuth UI flow*: Deferred out of V1 scope (`FR-012`, Constitution Scope Control).
  - *Client-side mode toggle*: Rejected because a browser toggle risks accidental live posts or confusion between simulated and real results.

---

## 2. Two-Stage Instagram Publishing Orchestration

- **Decision**: Execute live single-image publishing on the Express backend as two sequential server-to-server `POST` requests against the centralized Meta Graph API base URL (`https://graph.facebook.com/v27.0`):
  1. Stage 1 — Media Container Creation: `POST /{ig_user_id}/media` (`image_url`, `caption`) → returns `creation_id`.
  2. Stage 2 — Media Publication: `POST /{ig_user_id}/media_publish` (`creation_id`) → returns published media ID.
  Report overall publishing success (`200`) **only** when Stage 2 returns a published media ID. If Stage 1 succeeds and Stage 2 fails, return a structured partial-failure error (`failedStep: "publish_container"`) and record both stages in the transient operation log.
- **Rationale**: Directly matches the manually verified Graph API Explorer / Postman publishing sequence and Constitution Principles 3 & 4 ("Do not assume that a successful media-container creation means publishing has succeeded").
- **Alternatives Considered**:
  - *Single combined endpoint assumption*: Rejected because Meta's publishing contract requires separate container creation and publication stages.
  - *Background job queue*: Rejected under Constitution Principle 1 ("Avoid introducing databases, queues... without a documented requirement").

---

## 3. Dashboard Account Information Lookup (`FR-009`)

- **Decision**: Expose `GET /api/account` on the backend. In `mock` mode, return deterministic simulated account metadata (`mode: "mock"`, simulated `igUserId`, `username`, and readiness status). In `live` mode, use the backend-managed `META_ACCESS_TOKEN` and `IG_USER_ID` against `https://graph.facebook.com/v27.0` to retrieve the target account's `id` and `username` (verifying exact field query compatibility against the manually tested token before implementation). If `live` mode credentials are missing or the lookup fails, return a sanitized error notice so the UI disables live publishing while still rendering safely.
- **Rationale**: Incorporates the `speckit.clarify` resolution (Question 1 → Option B) and SRS Section 4.2 without exposing the backend token to the browser.
- **Alternatives Considered**:
  - *Local readiness status only (no live lookup)*: Rejected during `/speckit.clarify` in favor of live username confirmation on load.

---

## 4. Transient Session Logs & Security Redaction

- **Decision**: Maintain an in-memory bounded array (e.g., capped at the most recent 100 `OperationLogEntry` records) inside the Express backend process for the running session (cleared on server restart or `DELETE /api/logs`), plus return newly created entries directly inside `POST /api/posts/publish` and `GET /api/account` responses. Route all log entries and error payloads through a centralized `redactor` utility that strips any `access_token`, `Authorization`, `secret`, or token-like values before storing, logging to console, or returning to React.
- **Rationale**: Aligns with `FR-010`, `FR-011`, `SC-005`, and Constitution Principles 1 & 2 (no database in V1, zero credential exposure).
- **Alternatives Considered**:
  - *Database or file-based log persistence*: Rejected under V1 no-database constraint (`FR-011`).
  - *Frontend-only logging*: Rejected because backend stage failures (Stage 1 vs. Stage 2 HTTP statuses from Meta) originate on the server.

---

## 5. Input Validation & Preview Behavior

- **Decision**: Enforce dual validation (client UX feedback + authoritative backend validation):
  - `imageUrl`: Required string; parsed via standard `URL` constructor; restricted to `http:` and `https:` schemes (unless narrowed during final clarification); rejects embedded credentials (`username:password@`) and non-web schemes (`file:`, `javascript:`, `data:`).
  - `caption`: Optional string; defaults to `""` when omitted; bounded to Instagram's standard 2,200-character limit.
  - *Browser Preview*: `ImagePreview` renders the entered `imageUrl` and warns the user on load failure without blocking submission (per [spec.md](file:///c:/SDD/instagram-api-tester/instagram-api-tester/specs/001-instagram-image-publishing/spec.md#L121)).
  - *In-Flight Guard*: Disable the Publish button while a publish request is active to prevent duplicate submissions.
- **Rationale**: Satisfies `FR-002`, `FR-003`, `FR-004`, `SC-002`, and documented spec Assumptions without requiring external dependencies.
- **Alternatives Considered**:
  - *Backend `HEAD` pre-fetch of image URL*: Deferred as unnecessary complexity for V1 (and risks SSRF surface or false negatives on CDNs that block `HEAD` requests); Meta's Stage 1 container endpoint validates remote media reachability directly.

---

## 6. Testing & Verification Strategy

- **Decision**: Use Node.js's built-in test runner (`node --test` on Node `v22.19.0`) with Express HTTP/service unit and mocked integration tests (mocking Meta API `fetch` calls) in `backend/tests/`, paired with Vite production builds (`npm run build`) and manual verification checklists in `quickstart.md` (covering both `mock` mode and `live` mode).
- **Rationale**: Zero additional test-runner dependencies required on the backend (`Simplicity First`), fast execution, and full coverage of validation, redaction, two-stage failure handling, and mock-mode labeling (`SC-001`–`SC-005`).
- **Alternatives Considered**:
  - *Heavy E2E browser framework (Playwright/Cypress) in V1*: Overkill for a single-page V1 demo; can be added later if scope expands.
