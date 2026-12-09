# Quickstart & Validation Guide: Instagram Single Image Content Publishing Demo

**Feature**: `001-instagram-image-publishing`  
**Date**: 2026-12-09  
**References**: [spec.md](spec.md), [data-model.md](data-model.md), [api-contracts.md](contracts/api-contracts.md)

---

## 1. Prerequisites

- Node.js `v22+` and `npm` installed.
- Dependencies installed in both `backend/` and `frontend/`.
- Local `backend/.env` created from `backend/.env.example` (never committed to Git).
  - For **Mock Mode** testing: set `PUBLISH_MODE=mock` (no Meta credentials required).
  - For **Live Mode** testing: set `PUBLISH_MODE=live` along with `META_API_BASE_URL`, `IG_USER_ID`, and `META_ACCESS_TOKEN` in `backend/.env`.

---

## 2. Running Locally

1. **Start Backend** (from `backend/`):
   - `npm run dev` (or `npm start`) — listens on `PORT` (default `5000`).
   - Verify health: `GET http://localhost:5000/api/health` returns `200` with `{ success: true, data: { status: "ok", mode: ... } }`.
2. **Start Frontend** (from `frontend/`):
   - `npm run dev` — listens on `http://localhost:5173` and proxies `/api/*` to the backend.
   - Verify production bundle: `npm run build` completes with exit code `0`.

---

## 3. Automated Verification Scenarios

Run backend automated tests (from `backend/`): `npm test` (using Node's built-in `node --test` runner with mocked Meta `fetch` calls):

1. **Input Validation (`SC-002`)**: Submitting empty, malformed, or `javascript:`/`file:` `imageUrl` values to `POST /api/posts/publish` returns `400 VALIDATION_ERROR` without calling Meta.
2. **Mock Mode Behavior (`SC-004`)**: With `PUBLISH_MODE=mock`, `GET /api/account` and `POST /api/posts/publish` return `mode: "mock"`, `isMock: true`, simulated IDs, and mock operation logs without external network calls.
3. **Two-Stage Live Success (`SC-001`)**: With mocked Meta responses, `POST /api/posts/publish` calls `/{ig_user_id}/media` then `/{ig_user_id}/media_publish` in order, returning `published: true`, `publishedMediaId`, and two sanitized success log entries.
4. **Partial & Upstream Failure Handling (`SC-003`)**:
   - Stage 1 failure aborts Stage 2 and returns `MEDIA_CREATE_FAILED`.
   - Stage 1 success + Stage 2 failure returns `MEDIA_PUBLISH_FAILED` with `creationId` recorded and both stage logs preserved.
   - Missing live env credentials return `CONFIG_ERROR`.
5. **Zero Credential Leakage (`SC-005`)**: Inspecting error payloads, `GET /api/account`, `POST /api/posts/publish`, and `GET /api/logs` confirms `META_ACCESS_TOKEN` never appears in any response or log string.

---

## 4. End-to-End Manual Validation Scenarios

### Scenario A: Explicit Mock Mode Walkthrough
1. Set `PUBLISH_MODE=mock` in `backend/.env` and start backend + frontend.
2. Open `http://localhost:5173`. Confirm a prominent **Mock Mode** banner/badge is visible and simulated account info appears.
3. Enter a valid public image URL and caption; verify the image preview renders alongside the caption.
4. Click Publish; verify simulated success displays a mock media ID clearly labeled as simulated/mock and two mock entries appear in the API Operation Logs panel.

### Scenario B: Live Single-Image Publish Walkthrough
1. Set `PUBLISH_MODE=live`, `META_API_BASE_URL=https://graph.facebook.com/v27.0`, valid `IG_USER_ID`, and valid backend-managed `META_ACCESS_TOKEN` in `backend/.env`.
2. Open `http://localhost:5173`. Confirm account readiness displays the live Instagram `username` and `igUserId` without exposing any token in the UI or browser DevTools Network/Storage tabs.
3. Enter a publicly accessible image URL and caption, confirm image preview renders, and click Publish.
4. Confirm success banner displays the returned `publishedMediaId`, both Stage 1 and Stage 2 entries appear in Operation Logs with HTTP `200`, and verify the post appears on the target Instagram Professional account.
