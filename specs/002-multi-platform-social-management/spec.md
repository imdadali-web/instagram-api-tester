# Feature Specification: Multi-Platform Social Media Management

**Feature Branch**: `002-multi-platform-social-management`  
**Created**: 2026-12-09  
**Status**: Draft (Clarified; Pending Constitution Scope Amendment)  
**Input**: User description: "Upgrade the existing Instagram Image Publishing Demo into a Multi-Platform Social Media Management Dashboard. Feature name: Multi-Platform Social Media Management."

> **Governance & Constitution Constraint**: This specification expands the project beyond the V1 baseline defined in `.specify/memory/constitution.md` (`Scope Control` and `Simplicity First`), which currently prohibits OAuth UI, multiple accounts, persistent publishing history, and databases without an approved scope change. Ratification or amendment of the project constitution is required before planning and implementation begin.

## Clarifications

### Session 2026-12-09

- Q: How are dashboard users authenticated to establish account ownership? (FR-006) → A: Single operator/admin login protecting one shared agency workspace.
- Q: Which media input methods and post types are supported per platform? (FR-008) → A: Instagram Professional supports image URL + caption; Facebook Pages support text-only posts and image URL (plus optional direct image upload).
- Q: Should Publishing History allow post editing/deletion where supported or stay read-only? (FR-010) → A: Strictly read-only Publishing History (view status, media ID, and sanitized details only; no edit/delete actions).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Connect Multiple Social Accounts via Official Authorization (Priority: P1)

A workspace user wants to connect one or more Instagram Professional accounts (Business or Creator) and Facebook Pages—including accounts managed by external clients who grant consent—using official platform authorization without ever entering social passwords, and disconnect accounts at any time.

**Why this priority**: Multi-account connection via official OAuth is the foundational capability that separates V2 from the single-account V1 demo and unlocks client onboarding.

**Independent Test**: Can be tested independently by initiating a new platform connection, completing (or simulating in Mock Mode) official authorization consent, verifying the connected account appears with platform type, name, username, and active status, and verifying disconnection removes active publishing access.

**Acceptance Scenarios**:

1. **Given** an authenticated workspace user on the Connected Accounts view, **When** they click Connect Account for Instagram or Facebook and complete official authorization, **Then** the system retrieves authorized account details, encrypts and stores the access credentials strictly on the server, and displays the newly connected account as active.
2. **Given** an external client authorizes the application for their Instagram Professional account or Facebook Page, **When** authorization completes, **Then** the system registers those authorized accounts cleanly without requesting or storing any Instagram or Facebook password.
3. **Given** multiple accounts from the same platform (e.g., two Instagram Professional accounts or three Facebook Pages) are connected, **When** the user views Connected Accounts, **Then** each account is listed distinctly with its platform icon, account name, username, and connection status.
4. **Given** a connected account exists, **When** the user clicks Disconnect on that account, **Then** the system revokes or invalidates local authorization state cleanly and prevents further publishing to that account unless reconnected.
5. **Given** an authorization attempt fails, is cancelled, lacks required permissions, or uses an unsupported personal Instagram account, **When** the callback completes, **Then** the system rejects the unsupported/invalid connection and displays a clear error message without exposing credentials.

---

### User Story 2 - Compose, Preview, Validate, and Publish to a Selected Account (Priority: P1)

A workspace user wants to choose any connected Instagram Professional account or Facebook Page on the Create Post page, enter caption/content and media input (image URL + caption for Instagram; text-only, image URL, or optional direct image upload for Facebook Pages), preview the post, and publish strictly to the selected account while seeing immediate success or failure feedback.

**Why this priority**: Publishing content to a chosen connected account through official platform APIs is the primary daily value of the management dashboard.

**Independent Test**: Can be tested independently by selecting a connected Instagram account and a connected Facebook Page in turn (in Mock Mode or Live Mode), testing platform-specific validation rules, previewing the post, submitting, and confirming only the selected account is targeted and the outcome (with media ID on success) is displayed.

**Acceptance Scenarios**:

1. **Given** at least one active connected account exists, **When** the user selects a target account, supplies valid platform-appropriate media/caption inputs, reviews the preview, and submits, **Then** the system validates account ownership/authorization and publishes only to that selected account, returning the platform media identifier on success.
2. **Given** the user switches the selected account between Instagram Professional and Facebook Page, **When** inputs are validated, **Then** the composer applies platform-specific requirements (e.g., requiring supported image media for Instagram) and blocks invalid submissions before contacting external APIs.
3. **Given** a selected account has an expired or revoked token or insufficient permissions, **When** publishing is attempted, **Then** the system halts publishing, flags the account status appropriately, and displays an actionable reconnection/permission error without leaking tokens.
4. **Given** Mock Mode is enabled on the server, **When** the user publishes to a selected account (Instagram or Facebook Page), **Then** the system validates inputs, simulates publishing safely without calling live external APIs, and prominently labels the result as Mock Mode.

---

### User Story 3 - Navigate a Multi-Page SaaS Dashboard & Inspect Overview Activity (Priority: P2)

A user wants a modern, clean SaaS dashboard with persistent sidebar navigation linking Overview, Connected Accounts, Create Post, and Publishing History pages so they can monitor connected account health and recent publishing activity at a glance.

**Why this priority**: Dedicated navigation and clear visual hierarchy make multi-account workflows usable and replace the single-card V1 prototype layout without sacrificing V1 clarity.

**Independent Test**: Can be tested independently by navigating across all four sidebar views on desktop and mobile viewports and verifying loading, empty, error, and success states render cleanly without layout breakage or decorative clutter.

**Acceptance Scenarios**:

1. **Given** a user opens the application, **When** the Overview dashboard loads, **Then** they see summary counts/status of connected accounts alongside recent publishing activity and quick navigation to Create Post and Connected Accounts.
2. **Given** a user has no connected accounts or no publishing history yet, **When** they visit Connected Accounts, Overview, or Publishing History, **Then** clear empty states guide them toward the next action without broken layouts.
3. **Given** a user switches between desktop and mobile/tablet screens, **When** using sidebar navigation and cards, **Then** all views remain responsive, legible, and free of horizontal overflow.

---

### User Story 4 - Track Persistent Publishing History & Inspect Post Details (Priority: P2)

A user wants to browse a persistent history of published and failed post attempts—showing platform, account, caption, status, timestamp, and returned media ID—and open post details for troubleshooting or audit verification.

**Why this priority**: Multi-account teams need an audit trail of what was published to which account and when, plus clear visibility into failures.

**Independent Test**: Can be tested independently by publishing multiple posts across different accounts (including a failed attempt), reloading the application, opening the Publishing History page, and inspecting individual post detail views.

**Acceptance Scenarios**:

1. **Given** one or more publish attempts have completed, **When** the user opens Publishing History (even after refreshing or restarting), **Then** each entry displays platform, target account, caption snippet, publishing status (`success` or `failed`), timestamp, and returned media ID (when successful).
2. **Given** the user selects a post entry in Publishing History, **When** the post detail view opens, **Then** they see full caption, media reference, target account, stage/error details (sanitized), and returned platform media ID, with no unsupported edit/delete actions advertised.

---

### User Story 5 - Preserve V1 Instagram Capabilities & Extensible Provider Design (Priority: P3)

A maintainer wants the existing V1 Instagram publishing behavior, Mock Mode, backend validation, sanitized logging, and automated tests preserved and refactored into a clean provider-based architecture ready for future platforms (such as LinkedIn and YouTube).

**Why this priority**: Preserving V1 stability and organizing integrations behind a consistent provider contract prevents regressions while enabling future platform additions cleanly.

**Independent Test**: Can be tested independently by running existing V1 validation/redaction/publishing tests (adapted to the provider structure) and verifying Mock Mode and single-image Instagram publishing continue to pass.

**Acceptance Scenarios**:

1. **Given** the upgraded codebase is configured in Mock Mode, **When** a tester runs V1 single-image Instagram publishing scenarios, **Then** validation, two-stage simulation, sanitized operation logging, and explicit Mock indicators continue to work cleanly.
2. **Given** a developer inspects the platform integration architecture, **When** evaluating how to add a future platform (e.g., LinkedIn or YouTube), **Then** platform-specific authorization, validation, and publishing logic are isolated behind a uniform provider interface without duplicating core composer or history workflows.

---

### Edge Cases

- What happens when an authorization callback is received with a missing, expired, or mismatched anti-CSRF `state` parameter? The system MUST reject the callback immediately, log a sanitized security event, and display a safe authorization error.
- What happens when a user's Meta authorization returns only personal Instagram accounts or Facebook profiles without an eligible Instagram Professional account or Facebook Page? The system MUST exclude ineligible personal accounts and explain the Professional account / Page requirement clearly.
- What happens when a connected account's access token expires or permissions are revoked externally before publishing? The system MUST detect the authorization failure, update the account's status to indicate reconnection/re-authorization is needed, record the failed attempt in Publishing History, and never expose token data.
- What happens when Instagram media preparation succeeds (container created) but final publication fails? The system MUST record the attempt as failed in Publishing History with sanitized stage failure context and MUST NOT report publishing success.
- What happens when a user attempts to publish to an account they do not own or are not authorized to access? The server MUST reject the request with an authorization failure before calling any external platform API.
- What happens when a user looks for edit or delete options on a published post? Publishing History is strictly read-only in this release, so the system MUST NOT display or claim editing or deleting capabilities for published posts.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST use a provider-based integration architecture supporting Instagram Professional accounts (Business and Creator) and Facebook Pages through official platform APIs only, structured for extensibility to future platforms (such as LinkedIn and YouTube).
- **FR-002**: System MUST provide an official Meta OAuth authorization flow allowing users to connect multiple Instagram Professional accounts and Facebook Pages, including accounts owned by external clients who grant consent, without ever collecting or storing social account passwords.
- **FR-003**: System MUST validate OAuth `state` parameters for CSRF protection on every authorization callback and reject invalid, expired, or replayed callbacks.
- **FR-004**: System MUST store all OAuth access tokens and refresh/long-lived credentials strictly on the backend, encrypted at rest, and MUST NEVER expose tokens or secrets in frontend code, API responses, or logs.
- **FR-005**: System MUST support disconnecting connected accounts, removing or invalidating stored credentials cleanly, and handling token expiration, permission gaps, and connection errors with actionable user messages.
- **FR-006**: System MUST enforce single operator/admin login protecting the shared agency workspace and verify authenticated session authorization before viewing connected accounts, initiating OAuth connections, or executing any publish operation.
- **FR-007**: System MUST display a Connected Accounts management view listing all connected accounts (including multiple accounts from the same platform) with platform icon, account name, username, connection status, and connect/disconnect actions.
- **FR-008**: System MUST provide a Create Post workflow supporting target account selection, platform-appropriate inputs (image URL + optional caption for Instagram Professional; text-only posts and image URL or optional direct image upload for Facebook Pages), platform-specific validation, pre-publish preview, and single-target publishing exclusively to the chosen account.
- **FR-009**: System MUST persist publishing history across sessions, recording target platform, connected account, caption, media reference, publishing status, timestamp, and returned media ID (or sanitized error summary), and allow viewing full post details.
- **FR-010**: System MUST keep Publishing History strictly read-only (inspection of status, media ID, and sanitized details only) and MUST NOT implement or advertise editing or deleting of published posts in this release.
- **FR-011**: System MUST provide a modern SaaS dashboard UI featuring responsive sidebar navigation and dedicated views for Overview, Connected Accounts, Create Post, and Publishing History, each supporting loading, empty, error, and success states without decorative clutter.
- **FR-012**: System MUST preserve the existing V1 Instagram publishing workflow (two-stage container creation and publication), explicit Mock Mode for safe testing, backend input validation, sanitized logging, and core test coverage.
- **FR-013**: System MUST exclude out-of-scope features from this release: automated post scheduling, analytics and engagement reporting, AI caption generation, paid advertisements, personal Instagram account publishing, and unofficial browser automation or password-based connections.
- **FR-014**: Project documentation MUST cover system architecture, Meta OAuth flow, required platform permissions, environment variables, database schema, setup instructions, testing procedures, and clear identification of capabilities requiring Meta App Review and Advanced Access.

### Key Entities *(include if feature involves data)*

- **Platform Provider**: Abstract integration definition representing a supported social platform (`instagram`, `facebook_page`, and future providers) encapsulating supported post types, validation rules, authorization flow, and publishing steps.
- **Connected Account**: Represents an authorized external social account linked to the application, storing platform identifier, external account ID, account name, username, connection status (`active`, `expired`, `error`, `disconnected`), granted permission summary, encrypted token reference, and ownership association.
- **Encrypted Credential**: Server-only encrypted representation of an account's access token, token expiration timestamp, and encryption metadata stored securely at rest.
- **Post Submission**: Represents a user-authored publishing attempt targeting one specific Connected Account with content/caption, media reference (URL or uploaded asset), platform validation state, and operating mode (`live` or `mock`).
- **Publishing History Record**: Persisted record of each publish attempt capturing target platform, Connected Account reference, caption, media reference, final status (`success` or `failed`), timestamp, returned platform media ID (when successful), and sanitized error details (when failed).
- **Operation Log Entry**: Sanitized diagnostic trace capturing operation stage, status, and redacted outcome message for troubleshooting without exposing credentials.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Users can connect an eligible Instagram Professional account or Facebook Page via official OAuth and view it as active in Connected Accounts within 60 seconds (excluding external Meta login/consent prompts).
- **SC-002**: 100% of publish attempts target only the single user-selected Connected Account, with zero unintended cross-posting to other connected accounts.
- **SC-003**: 100% of invalid platform inputs (e.g., missing required image for Instagram, oversized captions, disconnected or unauthorized target account) are blocked with clear validation/authorization feedback before calling external publishing endpoints.
- **SC-004**: 100% of completed publish attempts (both successes and failures) appear in Publishing History and remain accessible across browser reloads and server restarts, with returned media IDs recorded on 100% of live/mock successes.
- **SC-005**: Security audit of stored credentials, browser network responses, UI bundles, and logs verifies 100% of access tokens are encrypted at rest on the server and 0 tokens or secrets appear in frontend responses or logs.
- **SC-006**: Existing V1 Mock Mode and single-image Instagram publishing workflows continue to pass 100% of preserved validation, redaction, and publishing regression checks.

## Assumptions

- **Constitution Scope Alignment**: Proceeding to implementation assumes the project team approves amending `.specify/memory/constitution.md` to permit V2 capabilities (OAuth UI, multi-account support, encrypted database persistence, and Facebook Pages).
- **Meta App Review & Standard vs. Advanced Access**: Live publishing to accounts owned by external clients (beyond app testers/admins) depends on passing Meta App Review and obtaining Advanced Access for the required permissions; during development/testing, standard access with app-role test accounts and Mock Mode covers verification.
- **Single-Account Target Per Publish**: Each Post Submission targets one selected account at a time (multi-account simultaneous fan-out is not implied unless explicitly added later).
- **Existing V1 Preservation**: Existing `backend/` and `frontend/` structure and tests are refactored incrementally into the provider-based architecture rather than discarded.
