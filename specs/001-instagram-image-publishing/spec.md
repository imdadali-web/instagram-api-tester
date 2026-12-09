# Feature Specification: Instagram Single Image Content Publishing Demo

**Feature Branch**: `001-instagram-image-publishing`  
**Created**: 2026-12-09  
**Status**: Draft  
**Input**: User description: "Instagram Single Image Content Publishing Demo. Focus on a minimal V1: Publish one image with a caption to Instagram. Use the existing backend-managed Page Access Token. Keep credentials server-side. Support explicit mock mode. Display publishing success or failure. No database, OAuth UI, scheduling, analytics, Reels, or carousel."

## Clarifications

### Session 2026-12-09

- Q: Should the dashboard actively fetch the Instagram account username from the live platform on load, or only display server-configured readiness status? (FR-009) → A: Automatically fetch and display live Instagram account ID and username on load in live mode, and simulated account details in mock mode.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Publish a Single Image Post with Caption (Priority: P1)

A demo operator wants to enter a publicly accessible image URL and a caption, review the post, and publish a single image to the configured Instagram Professional account using server-managed credentials, then immediately see whether publishing succeeded (including the published post identifier) or failed.

**Why this priority**: Publishing a single image with a caption and clearly reporting the final publishing outcome is the core value of the V1 demo.

**Independent Test**: Can be fully tested by submitting a valid publicly accessible image URL and caption while live mode is configured on the server, confirming the system executes publishing only upon explicit user submission, and verifying the resulting published post identifier or failure explanation is shown on screen.

**Acceptance Scenarios**:

1. **Given** the application is configured on the server with valid publishing credentials in live mode, **When** the user enters a valid public image URL and caption and clicks the Publish action, **Then** the system completes the publishing workflow and displays a success status along with the published media identifier.
2. **Given** the user submits a publish request, **When** the external platform rejects the image or fails during either stage of the publishing process (preparing the media item or finalizing publication), **Then** the system does not report success and displays a clear, actionable failure message without exposing any access tokens or server secrets.
3. **Given** the server lacks required publishing configuration or credentials in live mode, **When** the user views the workspace or attempts to publish, **Then** the system blocks live publishing and displays an understandable configuration error message.

---

### User Story 2 - Preview Image and Validate Inputs Before Publishing (Priority: P2)

A demo operator wants to preview the image from the entered URL and receive immediate feedback on invalid inputs before clicking Publish so mistakes are caught prior to sending a post to Instagram.

**Why this priority**: Visual review and input validation prevent broken or unintended posts from being submitted and reduce avoidable publishing errors.

**Independent Test**: Can be tested independently by entering valid, malformed, and unreachable image URLs along with captions of varying lengths, verifying preview rendering and validation feedback without needing to publish a live post.

**Acceptance Scenarios**:

1. **Given** the user enters a valid publicly accessible image URL, **When** the preview updates, **Then** the user sees the rendered image alongside the entered caption before deciding to publish.
2. **Given** the user enters an empty or malformed image URL, **When** the user attempts to submit, **Then** the system blocks the publishing request and displays a clear validation message explaining the issue.
3. **Given** the user enters an image URL that cannot be loaded in the browser preview, **When** the preview attempt fails, **Then** the system displays a visual warning indicating the image could not be previewed.

---

### User Story 3 - Test Publishing Safely in Explicit Mock Mode (Priority: P2)

A developer or reviewer wants to run the application in an explicitly configured mock mode to verify the end-to-end user flow, input validation, and result reporting without posting real content to Instagram or requiring live credentials.

**Why this priority**: Explicit mock mode enables safe development, automated testing, and demonstrations without polluting a live Instagram account, while preventing mock outcomes from being confused with real publication.

**Independent Test**: Can be tested independently by starting the application with mock mode enabled, submitting a valid image URL and caption, and verifying that a simulated success (or simulated failure) is returned with a prominent indicator stating that no real Instagram post was created.

**Acceptance Scenarios**:

1. **Given** the application is explicitly configured in mock mode, **When** the user opens the application, **Then** a prominent banner or badge indicates that Mock Mode is active and posts will not be published to Instagram.
2. **Given** mock mode is active, **When** the user submits a valid image URL and caption, **Then** the system validates the inputs, returns a simulated publishing result clearly labeled as a mock/simulated response (with a mock identifier), and never claims a real Instagram post was published.
3. **Given** mock mode is active, **When** the user submits invalid inputs (such as an empty or invalid image URL), **Then** the system still enforces input validation rules and reports the validation error.

---

### User Story 4 - View Server-Configured Account Context & Sanitized Operation Logs (Priority: P3)

A demo operator wants to see basic status about the configured publishing target/mode and review sanitized operation log entries for each publish attempt so they can diagnose whether a failure occurred during validation, media preparation, or final publication.

**Why this priority**: Clear operational visibility helps testers troubleshoot issues and verify two-stage publishing behavior while keeping credentials protected.

**Independent Test**: Can be tested independently by triggering successful and failed publish attempts (in mock or live mode) and verifying that each operation appears in the log panel with operation name, status outcome, and zero exposed tokens or secrets.

**Acceptance Scenarios**:

1. **Given** the server is configured for live mode with valid credentials, **When** the user opens the dashboard, **Then** the system automatically fetches and displays the target Instagram account ID, username, and active mode status (without exposing any access token or secret).
2. **Given** the server is configured in mock mode, **When** the user opens the dashboard, **Then** the system displays simulated account ID and username details clearly labeled as mock mode.
3. **Given** one or more publishing attempts have occurred in the current session, **When** the user inspects the operation logs panel, **Then** each entry displays the operation stage name, status outcome, timestamp, and a human-readable message with all sensitive credentials excluded.

---

### Edge Cases

- What happens when the first publishing stage (creating the media container) succeeds, but the second stage (publishing the media container) fails? The system MUST NOT report overall publishing success, MUST report that media preparation succeeded while final publication failed, and MUST record both stage outcomes separately in the operation logs.
- What happens when a user enters an image URL using an unsupported scheme (e.g., a local file path instead of a standard `http://` or `https://` web URL)? Both client feedback and validation MUST reject it before invoking external publishing.
- What happens when the external publishing service times out or returns an unexpected response shape? The system MUST surface an understandable error message to the user and log the failure outcome without crashing or exposing raw credentials.
- What happens when the browser is refreshed or the server restarts? Because V1 has no database, prior session operation logs are cleared cleanly and no stale credentials or publishing history are persisted.
- What happens when the live account lookup fails on dashboard load (e.g., invalid server credentials or temporary external error)? The system MUST display an understandable account-status error notice and prevent live publishing until valid account info is available, without exposing any tokens or secrets.
- What happens when a user leaves the caption blank? An empty caption is accepted unless platform limits are violated (see Assumptions).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST allow a user to input a publicly accessible image URL and a text caption for a single-image Instagram post.
- **FR-002**: System MUST display an image preview and allow the user to review the image and caption before publishing.
- **FR-003**: System MUST execute publishing only after the user explicitly triggers the Publish action.
- **FR-004**: System MUST validate the image URL (required, valid `http://` or `https://` web URL format) and caption (valid text within platform character limits) before initiating any publishing operation.
- **FR-005**: System MUST use server-side environment-managed credentials (the existing backend-managed Page Access Token and target Instagram account configuration) for live publishing and MUST NEVER transmit, embed, or expose access tokens or app secrets to the client browser.
- **FR-006**: System MUST handle live publishing as two distinct sequential stages—first creating a media container and second publishing that container—and MUST report overall publishing success only when the second stage confirms publication with a published media identifier.
- **FR-007**: System MUST support an explicitly configured mock mode that simulates validation and publishing outcomes without contacting Instagram, and MUST prominently label both the active UI state and any mock result so simulated outputs cannot be mistaken for live Instagram posts.
- **FR-008**: System MUST display clear publishing outcomes to the user, including the published media identifier on success or an understandable, actionable error message on failure.
- **FR-009**: System MUST automatically fetch and display the configured target Instagram account ID and username along with the active operating mode (`live` or `mock`) on dashboard load—returning simulated account details in mock mode and surfacing a clear error notice if the live lookup fails—without requiring an OAuth login UI in V1.
- **FR-010**: System MUST record and display basic transient, session-scoped operation logs showing operation stage name, status outcome, timestamp, and sanitized result/error message, while stripping any tokens, secrets, or sensitive credentials from all logs and error responses.
- **FR-011**: System MUST remain completely stateless with respect to persistent storage (no database, no persistent publishing history, and no user account storage in V1).
- **FR-012**: System MUST exclude out-of-scope capabilities from V1, specifically: OAuth login/disconnect UI flows, multiple account switching, scheduled publishing, analytics/insights, Reels, video posts, carousel posts, and AI caption generation.

### Key Entities *(include if feature involves data)*

- **Publishing Request**: Represents a user-submitted single-image post payload containing an image URL and optional caption, validated prior to execution.
- **Publishing Result**: Represents the outcome of a publish attempt, capturing operating mode (`live` or `mock`), overall status (`success` or `failure`), stage-specific progress (container creation vs. final publish), published media identifier (when successful), and sanitized error details (when failed).
- **Operation Log Entry**: Represents a transient, session-scoped diagnostic record of an executed stage, capturing timestamp, operation name, outcome status, and sanitized summary message.
- **Publishing Configuration**: Represents server-side environment settings determining whether the application runs in `live` or `mock` mode and holding protected target account/token credentials strictly on the server.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In live mode with valid configuration and a valid public image URL, 100% of verified single-image publish attempts return a published media identifier and display a confirmation state within 30 seconds under normal external network conditions.
- **SC-002**: 100% of invalid inputs (empty image URL, malformed URL, or unsupported URL scheme) are rejected with clear validation feedback before any external publishing call is attempted.
- **SC-003**: In 100% of simulated or real stage failures (including container-creation failure, publish-stage failure, or missing server credentials), the system reports failure rather than success and provides a human-readable reason.
- **SC-004**: 100% of mock-mode publish responses and UI states visibly display an explicit mock indicator, ensuring zero mock runs can be misinterpreted as live Instagram posts.
- **SC-005**: Security inspection of client network payloads, browser storage, UI views, and operation logs reveals 0 instances of exposed access tokens, app secrets, or raw credential parameters across all success and error paths.

## Assumptions

- **Server-Managed Credentials**: Per project decision and constitution, V1 uses the existing backend-managed Page Access Token configured via server environment variables rather than an interactive OAuth UI flow.
- **Single Target Account**: Only one Instagram Professional account is configured on the server for V1 demos; multi-account management is deferred.
- **Image Hosting & Format**: Users supply a publicly accessible image URL (pointing to an Instagram-supported image format such as JPEG); direct file upload from the user's device is outside V1 scope.
- **Caption Defaults**: Captions are optional (empty caption allowed) and subject to Instagram's standard text length constraints (up to 2,200 characters).
- **Preview Failure Handling**: If the browser image preview fails to load (for example due to remote hotlink/cross-origin restrictions in the browser), the UI warns the user rather than blocking submission, while server validation and external platform checks remain authoritative.
- **Transient Logs Only**: Because V1 uses no database, operation logs are transient for the current session only and are not persisted across restarts.
