# Quickstart & Validation Guide: Multi-Platform Social Media Management

**Feature**: `002-multi-platform-social-management`  
**Date**: 2026-12-09  
**References**: [spec.md](spec.md), [data-model.md](data-model.md), [api-contracts.md](contracts/api-contracts.md)

---

## 1. Prerequisites

- Node.js `v22+` and `npm` installed.
- Backend `.env` copied from `backend/.env.example` (never committed to Git) with:
  - `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` (or dev password setup documented in README)
  - `SESSION_SECRET` (32+ byte random string)
  - `TOKEN_ENCRYPTION_KEY` (32-byte hex/base64 key for AES-256-GCM token encryption)
  - `DATABASE_PATH` (defaults to `backend/data/social_manager.db`)
  - `PUBLISH_MODE=mock` (for safe local verification) or `PUBLISH_MODE=live` (with `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `META_API_BASE_URL`)

---

## 2. Automated Verification Suite

From `backend/`, run `npm test` (`node --test tests/*.test.js`):
1. **Encryption & Redaction**: Verify AES-256-GCM encrypt/decrypt round-trip, tamper rejection, and zero plaintext tokens in API/log payloads.
2. **Admin Auth & Ownership**: Verify unauthenticated requests to `/api/accounts`, `/api/posts/publish`, and `/api/history` return `401`, and valid login sets an `HttpOnly` session cookie.
3. **OAuth State & Account Lifecycle**: Verify invalid/replayed OAuth `state` is rejected, personal IG accounts are filtered out, connected accounts persist in SQLite, and Disconnect removes encrypted credentials.
4. **Provider Registry & Publishing**:
   - Instagram provider preserves V1 two-stage (`media` → `media_publish`) success, partial failure reporting, and rejects text-only or file uploads.
   - Facebook Page provider validates and publishes text-only, `imageUrl`, and multipart image uploads via mocked Meta HTTP responses.
   - Mock Mode simulates both Instagram and Facebook Page connections/publishing with `isMock: true`.
5. **Persistent Publishing History**: Verify successes and failures persist across DB re-reads and expose read-only details with no edit/delete endpoints.

From `frontend/`, run `npm run build` to verify clean production bundling.

---

## 3. End-to-End Walkthrough Scenarios

### Scenario A: Mock Mode Multi-Platform Walkthrough
1. Start backend (`PUBLISH_MODE=mock`) and frontend (`npm run dev`).
2. Sign in on `/login` with configured admin credentials; confirm Overview dashboard displays empty states and **Mock Mode Active** banner.
3. Open **Connected Accounts** and connect one mock Instagram Professional account and one mock Facebook Page; verify both appear with platform icons, names, usernames, and `active` status.
4. Open **Create Post**, select the Facebook Page, submit a text-only post, and confirm success + mock media ID. Switch to the Instagram account, verify text-only is blocked by validation, supply an image URL, preview, and publish.
5. Open **Publishing History**, reload the browser, confirm both posts persist, and click into post details to confirm read-only display.

### Scenario B: Live Meta OAuth & Publishing Walkthrough
1. Configure `PUBLISH_MODE=live` and valid Meta App OAuth/API settings in `backend/.env` (using App Admin/Tester accounts during development, or App-Reviewed Advanced Access for external client accounts).
2. Click **Connect Account** on `/accounts`, authorize via Meta's official OAuth screen, and verify authorized Pages and linked Instagram Professional accounts appear cleanly without exposing any token in DevTools.
3. Publish a test post to a selected account, verify returned live media ID in **Publishing History**, and confirm the post appears on the target platform.
