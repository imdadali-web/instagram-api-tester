# Technical Research: Multi-Platform Social Media Management

**Feature**: `002-multi-platform-social-management`  
**Date**: 2026-12-09  
**Inputs**: [spec.md](spec.md), [constitution.md](../../.specify/memory/constitution.md), current `backend/` and `frontend/` codebase

---

## 1. Persistence & Database Strategy (Constitution Exception Documented)

- **Decision**: Use **SQLite** (`better-sqlite3`) via a thin repository layer in `backend/src/db/` with deterministic SQL schema migrations executed on startup.
- **Rationale**: V2 explicitly requires persistent connected accounts, encrypted tokens at rest, OAuth CSRF state persistence, admin sessions, and persistent publishing history (`FR-003`, `FR-004`, `FR-009`, `SC-004`). SQLite requires zero external database daemon for local/demo setups while providing ACID transactions, foreign keys, and clean repository isolation if migrating to PostgreSQL in future versions.
- **Alternatives Considered**:
  - *JSON file storage*: Rejected due to race conditions on concurrent requests, lack of atomic transactions across `connected_accounts` and `encrypted_credentials`, and poor queryability for Publishing History.
  - *PostgreSQL required upfront*: Rejected for V2 local/demo ergonomics (`Simplicity First`), though the repository interface keeps PostgreSQL migration straightforward.

---

## 2. Token Encryption at Rest & Secret Hygiene

- **Decision**: Encrypt all stored OAuth tokens in `encrypted_credentials` using Node.js native `node:crypto` **AES-256-GCM** authenticated encryption with a 32-byte server-only `TOKEN_ENCRYPTION_KEY` from `backend/.env`, storing `{ ciphertext, iv, authTag, keyVersion }` per account. Extend the existing `backend/src/utils/redactor.js` so all dynamic decrypted tokens are included in redaction checks and never appear in HTTP responses, history records, or logs.
- **Rationale**: Native `node:crypto` adds zero third-party crypto dependencies, prevents silent ciphertext tampering via GCM auth tags, and preserves V1's strict zero-leakage guarantee (`SC-005`).
- **Alternatives Considered**:
  - *Plaintext DB storage*: Violates `FR-004` and security requirements.
  - *External KMS/Vault*: Overkill for V2 local/single-server deployment; `keyVersion` supports future key rotation.

---

## 3. Single-Admin Authentication & Shared Workspace Enforcement

- **Decision**: Protect the shared agency workspace with a single-admin login flow backed by an `admin_sessions` table and an `HttpOnly`, `SameSite=Lax`, `Secure` (in production) HMAC-signed session cookie (`SESSION_SECRET`). Admin credentials are verified against `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` (`crypto.scryptSync` + `crypto.timingSafeEqual`) stored in `backend/.env`. All state-changing routes validate session authentication plus `Origin`/`Referer` + `X-Requested-With` CSRF checks.
- **Rationale**: Satisfies `FR-006` (Q1 → Option B), guarantees unauthenticated callers cannot view client accounts or trigger publishing, and keeps V2 simpler than full multi-tenant user registration.
- **Alternatives Considered**:
  - *Multi-user registration/RBAC*: Rejected per Q1 clarification (`Option B`).
  - *Stateless JWT in `localStorage`*: Rejected to prevent XSS token theft; `HttpOnly` cookies stay inaccessible to frontend JavaScript.

---

## 4. Provider-Based Multi-Platform Architecture

- **Decision**: Refactor `backend/src/services/instagramService.js` incrementally into a modular `backend/src/providers/` architecture governed by a shared `providerRegistry.js` contract:
  - **`instagram` provider (`instagramProvider.js`)**: Preserves V1 two-stage `POST /{ig_user_id}/media` → `POST /{ig_user_id}/media_publish` (`image_url`, optional `caption`), `GET /{ig_user_id}?fields=id,username`, and explicit Mock Mode simulation. Supports `imageUrl` + optional caption (`supportsTextOnly: false`, `supportsImageUpload: false`).
  - **`facebook_page` provider (`facebookPageProvider.js`)**: Supports `text-only` posts (`POST /{page_id}/feed`), `imageUrl` posts (`POST /{page_id}/photos`), and optional direct image file upload (`POST /{page_id}/photos` multipart via `multer` memory storage, `<= 10 MB` image types only), plus Mock Mode simulation.
  - **Future extensibility (`linkedin`, `youtube`)**: New providers implement the same interface (`metadata`, `capabilities`, `validatePost`, `publishPost`, `verifyConnection`, `disconnect`) and register in `providerRegistry.js` without altering core composer, auth, or history modules.
- **Rationale**: Directly fulfills `FR-001`, `FR-008` (Q2 → Option A), `FR-012`, and preserves existing V1 behavior without unnecessary deletion.
- **Alternatives Considered**:
  - *Conditional `if/else` inside a monolithic `publishService`*: Rejected because adding Facebook Pages, LinkedIn, or YouTube would bloat validation and publishing paths.

---

## 5. Meta OAuth Flow, Multi-Account Discovery & App Review Dependencies

- **Decision**: Implement `oauthService.js` using Meta OAuth 2.0 with single-use `oauth_states` CSRF tokens (10-minute TTL, tied to active admin session). Upon callback:
  1. Exchange `code` server-side using `META_APP_ID` and `META_APP_SECRET`.
  2. Optionally exchange short-lived user token for long-lived token where supported by the configured Meta flow.
  3. Discover authorized Facebook Pages (`/{version}/me/accounts` returning Page IDs, names, and Page access tokens) and linked Instagram Professional accounts (`instagram_business_account` with `id`, `username`, `name`), filtering out unsupported personal Instagram accounts.
  4. Persist each selected/authorized Page and IG Professional account as distinct `connected_accounts` rows with their own `encrypted_credentials` (never treating Page and IG tokens as interchangeable).
  5. In **Mock Mode**, expose a simulated OAuth connection helper (`POST /api/oauth/mock/connect`) so developers/testers can connect mock Instagram Professional and mock Facebook Page accounts without live Meta credentials.
- **External Meta Dependencies & App Review**:
  - Live client onboarding beyond App Admins/Developers/Testers requires **Meta App Review** and **Advanced Access** for the Meta app's configured permissions, plus valid HTTPS OAuth Redirect URIs in production and an active Privacy Policy / Data Deletion callback URL in the Meta App Dashboard.
- **Rationale**: Satisfies `FR-002`, `FR-003`, `FR-005`, `FR-014`, and keeps Mock Mode testable end-to-end.

---

## 6. Frontend SaaS Dashboard Architecture & Incremental Preservation

- **Decision**: Upgrade `frontend/` incrementally with a lightweight client router (`react-router-dom`) and Tailwind CSS layout featuring:
  - Persistent responsive sidebar (`Overview`, `Connected Accounts`, `Create Post`, `Publishing History`) + top workspace status bar (`Mock Mode` / `Live Mode` indicator, admin sign-out).
  - Shared UI state primitives for loading skeletons, empty states, error alerts, and success banners with zero decorative clutter.
  - Preserve and adapt V1 components (`ImagePreviewPanel`, `PublishResultBanner`, `ApiLogsPanel`) into the new `CreatePostPage`, `ConnectedAccountsPage`, `OverviewPage`, `PublishingHistoryPage`, and `PostDetailModal/Page` (strictly read-only history per `FR-010`, Q3 → Option A).
- **Rationale**: Minimizes rewrites by reusing tested V1 Tailwind patterns, validation helpers, and `apiClient.js` conventions while delivering a clean multi-page SaaS UX (`FR-011`).

---

## 7. Dependencies Added Beyond V1 Baseline

- **Backend**:
  - `better-sqlite3`: Embedded SQLite persistence for accounts, encrypted credentials, sessions, OAuth states, and publishing history.
  - `multer`: In-memory multipart file handling (`memoryStorage`) for optional direct image uploads on Facebook Pages (`<= 10 MB` limit, image MIME check).
  - `cookie-parser`: Clean parsing of `HttpOnly` admin session cookies.
- **Frontend**:
  - `react-router-dom`: Client-side routing across `/`, `/accounts`, `/create`, `/history`, `/history/:id`, and `/login`.
- **Testing**: Continue using Node's built-in `node --test` runner on backend (testing encryption, OAuth state/CSRF, provider registry, Instagram & Facebook Page validation/publishing, ownership guards, history persistence, and V1 regression tests) plus `vite build` on frontend.
