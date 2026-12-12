# Implementation Plan: Multi-Platform Social Media Management

**Branch**: `002-multi-platform-social-management` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/002-multi-platform-social-management/spec.md`

## Summary

Incrementally upgrade the existing V1 Instagram Single Image Content Publishing Demo into a **Multi-Platform Social Media Management** SaaS dashboard (`frontend/` in React + Vite + Tailwind CSS + `react-router-dom`; `backend/` in Node.js + Express + SQLite). The upgrade introduces a **provider-based backend architecture** supporting Instagram Professional accounts (preserving V1 two-stage publishing and Mock Mode) and Facebook Pages, official Meta OAuth authorization with anti-CSRF state validation, AES-256-GCM encrypted token storage at rest, single-admin workspace authentication, persistent read-only publishing history, and a polished multi-page SaaS UI with sidebar navigation.

## Technical Context

**Language/Version**: JavaScript (ES Modules), Node.js `v22.19.0`, React `^19.3.1`  
**Primary Dependencies**:
- **Backend (Existing)**: `express ^5.3.0`, `cors ^2.8.6`, `dotenv ^18.0.10`, `nodemon ^3.1.14` (dev)
- **Backend (New for V2)**: `better-sqlite3` (embedded SQLite persistence), `cookie-parser` (signed `HttpOnly` admin session cookie), `multer` (in-memory multipart image uploads for Facebook Pages)
- **Frontend (Existing)**: `react ^19.3.1`, `react-dom ^19.3.1`, `vite ^8.4.2`, `@vitejs/plugin-react ^6.3.1`, `tailwindcss ^4.3.5`, `@tailwindcss/vite ^4.3.5`
- **Frontend (New for V2)**: `react-router-dom` (multi-page SaaS routing)  
**Storage**: Embedded SQLite database (`DATABASE_PATH`, e.g., `backend/data/social_manager.db`, gitignored) via repository layer for `admin_sessions`, `oauth_states`, `connected_accounts`, `encrypted_credentials`, `publishing_history`, and `operation_logs`  
**Testing**: Node.js built-in test runner (`node --test`) for encryption, OAuth state/CSRF, admin auth, provider validation/publishing, history persistence, and V1 regression tests; `vite build` + quickstart E2E walkthroughs on frontend  
**Target Platform**: Modern web browsers (desktop, tablet, mobile) + Node.js Express server  
**Project Type**: Web application (`frontend/` + `backend/`)  
**Performance Goals**: OAuth account connection within 60s excluding external Meta prompts (`SC-001`); `<30s` live publish operations under normal external network conditions; instant (`<200ms`) validation, history queries, and Mock Mode responses  
**Constraints**: Single-admin shared agency workspace; AES-256-GCM encrypted tokens strictly on backend; zero tokens in frontend/logs; strict V2 exclusions (no scheduling, analytics, AI captions, ads, personal IG accounts, or post edit/delete)  
**Scale/Scope**: Single shared agency workspace supporting multiple connected Instagram Professional accounts and Facebook Pages (including external client accounts once Meta App Review is approved)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / Standard | Pre-Research | Post-Design | Notes / Required Exception |
| :--- | :--- | :--- | :--- |
| **1. Simplicity First** | **EXCEPTION (Documented)** | **PASS (Justified)** | Introduces embedded SQLite (`better-sqlite3`) and `react-router-dom` to satisfy V2 encrypted persistence and multi-page UI requirements without external DB daemons or complex state frameworks. See Complexity Tracking. |
| **2. Security by Design** | PASS | PASS | Tokens encrypted at rest (`AES-256-GCM`), admin session via `HttpOnly` cookie, OAuth CSRF `state` validation, Origin/CSRF guards, `redactor.js` extended for multi-account tokens, `.env` gitignored. |
| **3. API Contract Compliance** | PASS | PASS | Centralized `META_API_BASE_URL` (`v27.0`), official Meta OAuth + Graph API providers only, distinct token types (`instagram_token` vs `facebook_page_token`), explicit Meta App Review/Advanced Access documentation. |
| **4. Reliability and Error Handling** | PASS | PASS | Separate provider stage handling, explicit `isMock`/`mode` badges, failed publishes recorded as `failed` in history, expired/revoked tokens transition account status to `expired`. |
| **5. Testability and Maintainability** | PASS | PASS | Incremental refactor preserving V1 `validators.js`, `redactor.js`, `httpClient.js`, `errorMiddleware.js`, and existing tests while introducing clean `providers/`, `db/`, and `pages/`. |
| **Scope Control & Governance** | **EXCEPTION (Amendment Needed)** | **PASS (Documented)** | `.specify/memory/constitution.md` currently restricts scope to V1 (`no OAuth UI, multiple accounts, persistent publishing history, databases`). **Formal Constitution Amendment required before coding** (see Complexity Tracking). |

## Project Structure

### Documentation (this feature)

```text
specs/002-multi-platform-social-management/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 architecture & security decisions
├── data-model.md        # Phase 1 SQLite schema, entities & state transitions
├── quickstart.md        # Phase 1 validation & walkthrough guide
├── contracts/
│   └── api-contracts.md # Phase 1 REST API, Provider & Meta App Review contracts
├── checklists/
│   └── requirements.md  # Spec quality checklist (16/16 passing)
└── spec.md              # Feature specification
```

### Source Code (Incremental Evolution of Existing `backend/` and `frontend/`)

```text
backend/
├── data/                           # Local SQLite database directory (gitignored)
├── src/
│   ├── config/
│   │   └── env.js                  # Extended: ADMIN_*, SESSION_SECRET, TOKEN_ENCRYPTION_KEY, DATABASE_PATH, META_APP_*, META_OAUTH_*
│   ├── db/
│   │   ├── database.js             # SQLite connection & startup schema migrations
│   │   ├── sessionRepo.js          # admin_sessions & oauth_states persistence
│   │   ├── accountRepo.js          # connected_accounts & encrypted_credentials queries
│   │   └── historyRepo.js          # publishing_history & operation_logs queries
│   ├── providers/
│   │   ├── providerRegistry.js     # Maps platform keys -> provider implementations
│   │   ├── instagramProvider.js    # Refactored from V1 instagramService (2-stage IG publish + mock)
│   │   └── facebookPageProvider.js # Facebook Page text, image URL, multipart upload + mock
│   ├── services/
│   │   ├── cryptoService.js        # AES-256-GCM token encryption/decryption
│   │   ├── adminAuthService.js     # Admin login/logout & password hash verification
│   │   ├── oauthService.js         # Meta OAuth start, state verification, callback discovery, mock connect & disconnect
│   │   ├── accountService.js       # Account listing, connection verification & ownership checks
│   │   ├── publishService.js       # Provider-dispatched validation, publish, token-expiry handling & history persistence
│   │   ├── historyService.js       # Read-only Publishing History & post detail queries
│   │   └── apiLogService.js        # Preserved redacting log service (backed by/synced with operation_logs)
│   ├── middleware/
│   │   ├── requireAdminAuth.js     # Validates signed HttpOnly admin_session cookie
│   │   ├── csrfGuard.js            # Validates Origin/Referer & X-Requested-With on mutations
│   │   ├── uploadMiddleware.js     # Multer memoryStorage image upload filter (<= 10 MB)
│   │   ├── validatePublishInput.js # Preserved/updated for provider-aware pre-checks
│   │   └── errorMiddleware.js      # Preserved centralized error normalizer & redactor
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── oauthController.js
│   │   ├── overviewController.js
│   │   ├── accountController.js
│   │   ├── postController.js
│   │   ├── historyController.js
│   │   └── logController.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── oauthRoutes.js
│   │   ├── overviewRoutes.js
│   │   ├── accountRoutes.js
│   │   ├── postRoutes.js
│   │   ├── historyRoutes.js
│   │   ├── logRoutes.js
│   │   └── healthRoutes.js         # Preserved
│   ├── utils/
│   │   ├── httpClient.js           # Preserved (extended for optional multipart FormData)
│   │   ├── redactor.js             # Preserved & extended with dynamic decrypted token scrubbing
│   │   └── validators.js           # Preserved V1 validators + shared Facebook Page validation helpers
│   ├── app.js
│   └── server.js
├── tests/
│   ├── validators.test.js          # Preserved + extended for FB Page rules
│   ├── cryptoAndAuth.test.js       # AES-256-GCM encryption, admin auth & OAuth CSRF state tests
│   ├── providers.test.js           # Instagram & Facebook Page provider tests (mock + live mocked fetch)
│   ├── history.test.js             # Persistent history, read-only detail & ownership tests
│   └── publish.test.js             # Preserved V1 regression + V2 end-to-end publishing integration tests
├── .env.example
└── package.json

frontend/
├── src/
│   ├── components/
│   │   ├── layout/
│   │   │   ├── DashboardLayout.jsx # SaaS sidebar navigation + responsive mobile drawer + top status bar
│   │   │   └── StateFeedback.jsx   # Clean loading, empty & error state primitives
│   │   ├── PlatformBadge.jsx       # Clean inline SVG platform icons & status badges
│   │   ├── AccountStatusCard.jsx   # Refactored account card for Connected Accounts & Overview
│   │   ├── ImagePreviewPanel.jsx   # Preserved & extended for URL + local image file preview
│   │   ├── PostComposerCard.jsx    # Refactored for account selector, platform validation & media mode
│   │   ├── PublishResultBanner.jsx # Preserved with live/mock badges & returned media ID
│   │   └── ApiLogsPanel.jsx        # Preserved sanitized diagnostics panel
│   ├── pages/
│   │   ├── LoginPage.jsx           # Single-admin workspace login
│   │   ├── OverviewPage.jsx        # Connected accounts summary & recent publishing activity
│   │   ├── ConnectedAccountsPage.jsx # Connect Meta OAuth / Mock Connect, verify, disconnect
│   │   ├── CreatePostPage.jsx      # Account selection, composer, preview, publish & logs
│   │   └── PublishingHistoryPage.jsx # Persistent history table/list + read-only Post Detail view
│   ├── services/
│   │   └── apiClient.js            # Preserved & extended with credentials: 'include', X-Requested-With, FormData support
│   ├── utils/
│   │   └── validators.js           # Preserved & extended per provider capabilities
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
├── index.html
├── vite.config.js
└── package.json
```

**Structure Decision**: Keep the existing `backend/` and `frontend/` directories and V1 utilities intact while refactoring service logic into `providers/`, adding a clean SQLite `db/` repository layer, and organizing the redesigned SaaS UI into `components/layout/` and `pages/`.

## External Meta Configuration & App Review Dependencies

1. **Meta App Setup**: Requires `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, configured OAuth authorization/token exchange endpoints, and `META_API_BASE_URL` (`https://graph.facebook.com/v27.0`) in `backend/.env`.
2. **Standard Access vs. Advanced Access**:
   - During development, App Admins/Developers/Testers can test OAuth and live publishing with **Standard Access**.
   - Onboarding and publishing for **external client accounts** requires passing **Meta App Review** and obtaining **Advanced Access** for the Page & Instagram permissions configured in the Meta App, plus HTTPS callback/privacy/data-deletion URLs in production.
3. **Documentation Deliverable (`FR-014`)**: Plan includes updating `README.md` and adding `docs/multi-platform-architecture.md` (covering architecture, Meta OAuth flow, permissions & App Review matrix, environment variables, SQLite schema, setup, and test commands) without overwriting V1 [SRS.md](../../docs/instagram-api-tester/SRS.md).

## Complexity Tracking

| Exception / Governance Gate | Why Needed | Simpler Alternative Rejected Because |
| :--- | :--- | :--- |
| **Constitution `Scope Control` Amendment (`OAuth UI`, `multi-account`, `persistent history`, `Facebook Pages`)** | Explicitly mandated by user's V2 feature request (`spec.md` `FR-001`–`FR-014`). | Keeping V1 single-token scope cannot support client OAuth onboarding, multi-account selection, or persistent history. Requires team approval via `/speckit.constitution` before coding. |
| **Database Introduction (`SQLite` via `better-sqlite3`)** | Required to persist encrypted OAuth credentials (`FR-004`), CSRF states (`FR-003`), admin sessions (`FR-006`), and publishing history (`FR-009`) across restarts. | In-memory V1 storage loses connected client accounts and history on restart; plaintext JSON files lack ACID transactions and safe credential separation. |
