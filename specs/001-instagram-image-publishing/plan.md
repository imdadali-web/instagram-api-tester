# Implementation Plan: Instagram Single Image Content Publishing Demo

**Branch**: `001-instagram-image-publishing` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-instagram-image-publishing/spec.md`

## Summary

Build the V1 **Instagram Single Image Content Publishing Demo** as a decoupled web application (`frontend/` in React + Vite + Tailwind CSS; `backend/` in Node.js + Express). The backend manages all Meta credentials via environment variables, supports an explicit server-configured `mock` or `live` operating mode, fetches target account readiness (`GET /api/account`), validates incoming image URLs and captions, orchestrates the two-stage Meta publishing workflow (`POST /{ig_user_id}/media` followed by `POST /{ig_user_id}/media_publish` against `https://graph.facebook.com/v27.0`), and records sanitized transient operation logs without exposing secrets or using a database.

## Technical Context

**Language/Version**: JavaScript (ES Modules), Node.js `v22.19.0`, React `^19.3.1`  
**Primary Dependencies**:
- Backend: `express ^5.3.0`, `cors ^2.8.6`, `dotenv ^18.0.10`, `nodemon ^3.1.14` (dev)
- Frontend: `react ^19.3.1`, `react-dom ^19.3.1`, `vite ^8.4.2`, `@vitejs/plugin-react ^6.3.1`, `tailwindcss ^4.3.5`, `@tailwindcss/vite ^4.3.5`  
**Storage**: N/A (no database in V1; transient in-memory operation log buffer bounded per process session)  
**Testing**: Node.js built-in test runner (`node --test`) for backend unit & mocked-Meta integration tests; `vite build` + manual quickstart verification for frontend/E2E  
**Target Platform**: Modern web browsers (desktop, tablet, mobile) + Node.js Express server  
**Project Type**: Web application (`frontend/` + `backend/`)  
**Performance Goals**: End-to-end live single-image publish confirmation within 30 seconds under normal external network conditions (`SC-001`); near-instant (`<200ms`) validation and mock responses  
**Constraints**: Server-side credentials only; zero token exposure in frontend or logs; no database; no OAuth UI, scheduling, analytics, Reels, carousels, or multi-account management  
**Scale/Scope**: Single-user V1 demo targeting one server-configured Instagram Professional account

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / Standard | Pre-Research Gate | Post-Design Re-Check | Notes |
| :--- | :--- | :--- | :--- |
| **1. Simplicity First** | PASS | PASS | Minimal V1 scope only; no database, queues, or extra dependencies (`node --test` used instead of adding test frameworks). |
| **2. Security by Design** | PASS | PASS | `META_ACCESS_TOKEN` stays exclusively in backend `.env`; `redactor.js` scrubs tokens/secrets from all logs and error responses; client + server input validation enforced. |
| **3. API Contract Compliance** | PASS | PASS | Centralized `META_API_BASE_URL=https://graph.facebook.com/v27.0`; explicit two-stage `media` → `media_publish` separation; exact `GET` account-lookup query verified before live execution. |
| **4. Reliability and Error Handling** | PASS | PASS | Stage 1 success + Stage 2 failure explicitly reported as failure (`MEDIA_PUBLISH_FAILED`); `mode` & `isMock` prominently distinguish mock runs from live posts. |
| **5. Testability and Maintainability** | PASS | PASS | Clear separation across `frontend/src/*` and `backend/src/*` (`config`, `routes`, `controllers`, `services`, `middleware`, `utils`); quickstart & automated mocked tests defined. |
| **Scope Control & Governance** | PASS | PASS | Strictly excludes OAuth UI, multi-account management, Reels, videos, carousels, scheduling, analytics, and persistent history. |

## Project Structure

### Documentation (this feature)

```text
specs/001-instagram-image-publishing/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   └── api-contracts.md # Phase 1 output (internal REST + Meta contract)
├── checklists/
│   └── requirements.md  # Spec quality validation checklist
└── spec.md              # Feature specification
```

### Source Code (repository root)

```text
backend/
├── src/
│   ├── config/
│   │   └── env.js                  # Loads & validates PUBLISH_MODE, META_API_BASE_URL, IG_USER_ID, META_ACCESS_TOKEN
│   ├── controllers/
│   │   ├── accountController.js    # GET /api/account handler
│   │   ├── logController.js        # GET /api/logs & DELETE /api/logs handlers
│   │   └── postController.js       # POST /api/posts/publish handler
│   ├── middleware/
│   │   ├── errorMiddleware.js      # Centralized error normalization & redaction
│   │   └── validatePublishInput.js # Request payload validation (imageUrl, caption)
│   ├── routes/
│   │   ├── accountRoutes.js
│   │   ├── healthRoutes.js
│   │   ├── logRoutes.js
│   │   └── postRoutes.js
│   ├── services/
│   │   ├── apiLogService.js        # Bounded transient in-memory operation log store
│   │   └── instagramService.js     # Mock & live Meta Graph API v27.0 client (account lookup, media, media_publish)
│   ├── utils/
│   │   ├── httpClient.js           # Fetch wrapper with timeout & safe error parsing
│   │   ├── redactor.js             # Recursive token/secret scrubber
│   │   └── validators.js           # URL scheme/format & caption length validators
│   ├── app.js                      # Express app wiring
│   └── server.js                   # Server entrypoint
├── tests/
│   ├── validators.test.js          # URL, caption & redactor unit tests
│   └── publish.test.js             # Mock mode, live 2-stage success, partial failure & token-leakage tests
├── .env.example
└── package.json

frontend/
├── src/
│   ├── components/
│   │   ├── AccountStatusCard.jsx   # Displays mode badge (Live/Mock), igUserId, username & readiness errors
│   │   ├── ApiLogsPanel.jsx        # Displays sanitized OperationLogEntry list + clear button
│   │   ├── ImagePreviewPanel.jsx   # Live image preview with loading & warning fallback states
│   │   ├── PostComposerCard.jsx    # imageUrl input, caption input, preview & explicit Publish button
│   │   └── PublishResultBanner.jsx # Clear success (media ID + mock badge if mock) or error banner
│   ├── services/
│   │   └── apiClient.js            # Fetch wrapper for /api/* routes
│   ├── utils/
│   │   └── validators.js           # Client-side URL & caption validation feedback
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
├── index.html
├── vite.config.js                  # Dev proxy /api -> http://localhost:5000
└── package.json
```

**Structure Decision**: Retain the repository's existing Option 2 web application layout (`backend/` + `frontend/`) already initialized in Phase 1, adding modular layers inside `backend/src/` and `frontend/src/` with zero duplicate directories and zero database layer.

## Complexity Tracking

> No Constitution Check violations exist; no complexity exceptions are required.
