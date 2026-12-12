# Feature Specification: Direct Media File Upload & Publishing

**Feature Branch**: `003-direct-media-upload`  
**Created**: 2026-12-09  
**Status**: Draft (Clarified)  
**Input**: User description: "Implement a new feature named Direct Media File Upload & Publishing for the existing Social Studio application. Allow users to upload image files directly from their computer instead of entering publicly hosted image URLs manually."

## Clarifications

### Session 2026-12-09

- Q: How should Live Mode handle Instagram upload publishing when local storage is active without a public HTTPS storage URL? (Edge Cases / FR-007) → A: Block live Instagram upload publishing upfront with a clear configuration error unless a public HTTPS storage URL/provider is configured (Mock Mode and Facebook Page binary uploads still work).
- Q: Should manual image URL entry be completely removed from the Create Post UI or kept behind a secondary toggle? (Edge Cases / FR-008) → A: Default composer to Direct File Upload (plus Text Only for Facebook Pages), and keep Manual Image URL behind a secondary optional toggle.
- Q: How should uploaded files be retained or cleaned up after upload/publishing? (Edge Cases / FR-009) → A: Clean up failed, replaced, removed, and abandoned uploads immediately; retain successfully published files (subject to explicit cleanup or TTL).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Upload Image File Directly in Post Composer (Priority: P1)

An authenticated workspace operator wants to select or drag-and-drop an image file (JPEG, JPG, or PNG) directly from their computer in the Create Post composer, see upload progress and an image preview, and replace or remove the selected image before publishing.

**Why this priority**: Direct file selection, upload, validation, and preview in the composer form the core user-facing capability replacing manual URL entry.

**Independent Test**: Can be tested independently by selecting or dragging valid (JPEG/PNG) and invalid (unsupported format or oversized) files into the composer, verifying preview rendering, upload progress feedback, clear validation errors, and remove/replace controls without needing to publish a live post.

**Acceptance Scenarios**:

1. **Given** an authenticated operator on the Create Post page with an active connected account selected, **When** they choose or drag-and-drop a valid JPEG, JPG, or PNG image within the configured size limit, **Then** the file uploads securely to the backend, displays upload progress, renders an image preview, and associates the uploaded media reference with the post draft.
2. **Given** an image has been selected or uploaded, **When** the user clicks Remove or selects a replacement file, **Then** the previous selection/preview clears cleanly and any temporary/replaced upload state is cleaned up safely.
3. **Given** the user drops or selects an unsupported file type (e.g., PDF, SVG, or executable) or a file exceeding the configured size limit, **When** validation runs on the client or server, **Then** the upload is rejected and a clear, actionable validation error is shown.

---

### User Story 2 - Publish Uploaded Media to Instagram Professional & Facebook Pages (Priority: P1)

An authenticated workspace operator wants to publish an uploaded image with an optional caption to any connected Instagram Professional account or Facebook Page (while preserving Facebook Page text-only posts and Mock Mode) and see the standard publishing result and history entry.

**Why this priority**: Connecting uploaded media to the existing provider-based publishing pipeline delivers end-to-end publishing value across both supported platforms and Mock Mode.

**Independent Test**: Can be tested independently in Mock Mode (and Live Mode when public HTTPS storage is configured) by uploading a valid JPEG/PNG file, submitting a post to a connected Instagram Professional account and a connected Facebook Page, and verifying the returned media ID, operation logs, and Publishing History record.

**Acceptance Scenarios**:

1. **Given** Mock Mode is active and an uploaded image is attached in the composer, **When** the operator publishes to a connected Instagram Professional account or Facebook Page, **Then** the system uses the uploaded media metadata/URL from the active storage provider, completes simulated publishing, labels the result as Mock Mode, and records the attempt in Publishing History.
2. **Given** Live Mode is active with a publicly accessible HTTPS media storage provider configured, **When** the operator publishes an uploaded image to an Instagram Professional account, **Then** the system passes the generated public HTTPS media URL to the Instagram publishing workflow and displays the returned media ID upon success.
3. **Given** Live Mode is active for a connected Facebook Page and an uploaded image is attached, **When** the operator publishes, **Then** the system publishes the uploaded photo to the selected Facebook Page and records the result in Publishing History.
4. **Given** a connected Facebook Page is selected and no image is uploaded, **When** the operator submits text content only, **Then** text-only Facebook Page publishing continues to work as before.

---

### User Story 3 - Enforce Secure Upload Validation, Access Control & Storage Abstraction (Priority: P2)

A platform maintainer wants uploaded files to be validated strictly on the server (MIME type, actual file signature/content, extension, and size), stored under unique server-generated filenames behind an extensible storage provider interface (local storage for dev/testing; cloud HTTPS storage interface for production), and protected by existing workspace authentication.

**Why this priority**: Accepting binary uploads introduces security and storage-coupling risks unless access controls, file content verification, path-traversal prevention, and storage abstraction are enforced from the start.

**Independent Test**: Can be tested independently via automated backend tests verifying unauthenticated upload rejection (`401`), spoofed extension/MIME content rejection (`400`), oversized file rejection, path-traversal prevention, unique generated filenames, safe cleanup on failure, and switching between local and mocked cloud storage providers.

**Acceptance Scenarios**:

1. **Given** an unauthenticated caller sends a request to the upload endpoint, **When** the server handles the request, **Then** it rejects the request before processing or storing any file.
2. **Given** an authenticated user uploads a file whose extension is `.jpg` or `.png` but whose actual binary file signature does not match a valid JPEG or PNG image, **When** server validation inspects the file content, **Then** the upload is rejected with a validation error and no file remains stored.
3. **Given** a user uploads a file named `../../etc/passwd.png` or any arbitrary filename, **When** the server stores the file, **Then** it ignores the user-supplied filename, generates a unique safe identifier, never exposes private filesystem paths, and serves/resolves media only through controlled storage provider methods.
4. **Given** an upload fails partway through validation or storage, **When** error handling runs, **Then** any temporary file created during the attempt is cleaned up and a sanitized error message is returned without leaking storage credentials.

---

### Edge Cases

- What happens when an authenticated operator selects an Instagram Professional account in Live Mode while the backend is using local development storage (`localhost` / non-HTTPS URL) without a public HTTPS storage URL/provider? The system MUST block live Instagram upload publishing upfront with a clear configuration error explaining that public HTTPS media storage is required (while allowing Mock Mode and Facebook Page direct uploads).
- What happens when a user needs to use an existing remote image URL instead of uploading a file? The composer defaults to Direct File Upload (plus Text Only for Facebook Pages) and exposes Manual Image URL behind a secondary optional toggle so existing URL workflows remain supported.
- What happens to uploaded files after publishing succeeds, fails, or when the user removes/replaces an image before publishing? Failed, replaced, removed, and abandoned temporary uploads MUST be cleaned up immediately; successfully published media files are retained by the storage provider (subject to explicit cleanup or TTL).
- What happens when a user drags multiple files onto the upload dropzone at once? The composer MUST accept only a single image file (rejecting or ignoring multi-file drops with a clear single-image message).
- What happens when the configured cloud or local storage provider fails or runs out of space? The upload endpoint MUST return a sanitized storage error, clean up any temporary buffers/files, and avoid leaking storage access keys or internal filesystem paths.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST allow authenticated users to select or drag-and-drop a single image file (JPEG, JPG, or PNG) in the Create Post composer, display upload progress and an image preview, and provide controls to remove or replace the selected image before publishing.
- **FR-002**: System MUST enforce configurable file size limits on both the client UI (immediate feedback) and server upload endpoint before accepting or persisting media.
- **FR-003**: System MUST provide an authenticated backend upload endpoint protected by the existing single-admin workspace session and anti-CSRF checks, rejecting unauthenticated upload requests.
- **FR-004**: System MUST validate every uploaded file on the server across four checks—MIME type, file extension (`.jpg`, `.jpeg`, `.png`), actual binary file content/signature, and file size—and reject spoofed or invalid files.
- **FR-005**: System MUST generate unique, unpredictable server filenames for all stored uploads, completely ignoring user-supplied filenames for storage paths, preventing path traversal, and never exposing private server filesystem paths or storage credentials to clients or logs.
- **FR-006**: System MUST implement a provider-based media storage abstraction supporting local storage for development/testing and an extensible interface capable of supporting cloud object/media providers (such as S3 or Cloudinary) for production public HTTPS delivery.
- **FR-007**: System MUST generate publicly accessible HTTPS media URLs from the active production storage provider when required by Meta publishing, MUST NOT assume `localhost` URLs are reachable by Meta, MUST block live Instagram upload publishing upfront with a clear configuration error when only non-public local storage is configured, and MUST NOT claim production-ready Meta publishing without configured and verified public HTTPS storage.
- **FR-008**: System MUST default the Create Post composer to Direct File Upload (plus Text Only for Facebook Pages) while keeping Manual Image URL available behind a secondary optional toggle, and integrate uploaded media into publishing for both Instagram Professional and Facebook Pages (preserving Mock Mode, operation logs, and Publishing History).
- **FR-009**: System MUST handle failed uploads, invalid files, and storage provider failures safely by returning clear, sanitized error messages, immediately cleaning up failed, replaced, removed, or abandoned temporary uploads while retaining successfully published files.
- **FR-010**: System MUST maintain existing security, OAuth, connected account management, Publishing History (read-only), Mock Mode, and unrelated dashboard views without regression or automatic switching to Live Mode.
- **FR-011**: Project documentation MUST cover upload API contracts, supported image formats and size limits, local storage setup, production HTTPS storage configuration (e.g., S3/Cloudinary requirements), and why Instagram requires publicly accessible HTTPS media URLs.

### Key Entities *(include if feature involves data)*

- **UploadedMedia**: Represents a validated image upload stored via the active storage provider, capturing unique media identifier, generated safe filename, validated MIME type, byte size, storage provider key, public/resolved URL (when applicable), creation timestamp, and temporary/retained status.
- **MediaStorageProvider**: Abstract storage contract defining save, retrieve/resolve URL, and delete/cleanup operations for local development storage and production HTTPS cloud storage implementations.
- **PublishingSubmission (Extended)**: Extends post submission with uploaded media reference alongside existing target account selection, optional caption/post text, and operating mode (`live` or `mock`).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Users can select or drag-and-drop a valid JPEG/JPG/PNG image, complete upload, and see the rendered preview within 3 seconds for standard demo images (under 5 MB) in local/Mock testing.
- **SC-002**: 100% of invalid uploads (wrong extension, spoofed MIME/file signature, oversized file, or unauthenticated request) are rejected by the server with clear error responses and 0 leftover temporary files.
- **SC-003**: 100% of stored files use server-generated unique names, and 0 private filesystem paths or storage secrets appear in API responses, UI states, or logs.
- **SC-004**: 100% of Mock Mode single-image publishing flows work end-to-end using directly uploaded JPEG/PNG files across both Instagram Professional and Facebook Page accounts and appear accurately in Publishing History.
- **SC-005**: 100% of existing V1/V2 regression tests (admin auth, OAuth, encryption, provider publishing, history, and existing Mock Mode checks) continue to pass after integrating direct media upload.

## Assumptions

- **Existing Auth & Architecture Reuse**: Upload endpoints reuse the existing single-admin session cookie, CSRF guard, SQLite Publishing History, and `providerRegistry` architecture established in feature `002-multi-platform-social-management`.
- **Configurable Upload Size Limit**: Unless specified otherwise during planning, default maximum upload size is configurable via environment variable (e.g., 8 MB or 10 MB aligned with platform image limits).
- **Local vs. Production Storage Split**: Local storage serves development and Mock Mode testing only; production live Instagram publishing requires a public HTTPS storage provider (such as S3 or Cloudinary) reachable by Meta's servers.
- **No Unrelated UI Redesign**: Only the Create Post composer (and minimal related media preview/history display if needed) is updated; Overview, Connected Accounts, Sidebar, and Login views remain unchanged.
