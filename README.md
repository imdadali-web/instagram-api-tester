# Instagram API Tester

A V1 demo web application to preview and publish a single-image post with a caption to an Instagram Professional account using server-managed Meta Instagram Graph API credentials, with explicit **Mock Mode** support and transient sanitized API operation logs.

## V1 Scope & Features

- **Account Context Display**: Shows active mode (`Mock` or `Live`), target Instagram Account ID, username, and readiness errors.
- **Image Post Composer & Preview**: Accepts a publicly accessible `http://` / `https://` image URL and optional caption (up to 2,200 characters) with live browser preview.
- **Two-Stage Live Publishing**: Executes `POST /{ig_user_id}/media` followed by `POST /{ig_user_id}/media_publish` strictly on the Express backend.
- **Explicit Mock Mode**: Simulates validation and publishing safely on the backend with prominent mock indicators so simulated results are never confused with live posts.
- **Sanitized Operation Logs**: Displays transient, in-session operation stages, HTTP statuses, and redacted messages.
- **Excluded in V1**: Database persistence, OAuth login UI, multi-account management, scheduling, analytics, Reels, video posts, and carousels.

## Technology Stack

- **Frontend**: React.js, Vite, Tailwind CSS
- **Backend**: Node.js, Express.js
- **External API**: Meta Instagram Graph API (`https://graph.facebook.com/v27.0`)
- **Storage**: None (transient in-memory session logs only)

## Project Structure

- `frontend/` – React + Vite + Tailwind CSS application
- `backend/` – Express server, validation, redaction, and Instagram service
- `docs/` – Project SRS ([`docs/instagram-api-tester/SRS.md`](docs/instagram-api-tester/SRS.md))
- `specs/` – Spec Kit specifications, plans, contracts, and task checklists

## Local Setup & Running

### 1. Backend (`backend/`)

1. Copy `backend/.env.example` to `backend/.env` (never commit `.env`).
2. Configure `PUBLISH_MODE`:
   - `PUBLISH_MODE=mock` (default, safe local simulation—no Meta credentials required)
   - `PUBLISH_MODE=live` (requires `META_API_BASE_URL`, `IG_USER_ID`, and `META_ACCESS_TOKEN` in `backend/.env`)
3. Install dependencies (if not already installed) and start:
   - `cd backend`
   - `npm run dev` (development with auto-reload) or `npm start`
   - Run automated tests: `npm test`

### 2. Frontend (`frontend/`)

1. Install dependencies (if not already installed) and start:
   - `cd frontend`
   - `npm run dev` (runs at `http://localhost:5173` and proxies `/api/*` to `http://localhost:5000`)
   - Production build: `npm run build`

## Documentation

- SRS: [`docs/instagram-api-tester/SRS.md`](docs/instagram-api-tester/SRS.md)
- Feature Spec & Plan: [`specs/001-instagram-image-publishing/spec.md`](specs/001-instagram-image-publishing/spec.md), [`specs/001-instagram-image-publishing/quickstart.md`](specs/001-instagram-image-publishing/quickstart.md)
