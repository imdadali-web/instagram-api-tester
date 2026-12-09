# Instagram Content Publishing Demo — Project Constitution

## Core Principles

### 1. Simplicity First

- Build only features required by the approved V1 scope.
- Prefer simple, maintainable solutions over unnecessary abstractions.
- Avoid introducing databases, queues, complex state management, or additional infrastructure without a documented requirement.
- Do not implement future features speculatively.

### 2. Security by Design

- Instagram and Facebook access tokens must remain exclusively on the backend.
- Store credentials in environment variables; never hardcode or commit secrets.
- Never expose access tokens in frontend responses, logs, error messages, or Git history.
- Maintain `.env.example` with placeholder values only.
- Validate and sanitize incoming user input at the backend boundary.

### 3. API Contract Compliance

- Follow the official Meta Instagram Graph API documentation.
- Keep API requests, parameters, and response handling consistent with the documented API contract.
- Keep API configuration, including the Graph API version, centralized.
- Handle external API errors and unexpected responses explicitly.
- Do not assume that a successful media-container creation means publishing has succeeded.

### 4. Reliability and Error Handling

- Validate required inputs before initiating publishing operations.
- Handle media-container creation and media publishing as separate stages.
- Return clear, actionable error messages without exposing sensitive information.
- Prevent mock-mode behavior from being mistaken for real Instagram publishing.
- Never report publishing success unless the publishing operation has actually succeeded.

### 5. Testability and Maintainability

- Keep frontend, backend, and external API responsibilities separated.
- Use modular code with clear naming and consistent conventions.
- Test important validation, error-handling, and publishing scenarios.
- Preserve existing working functionality when making changes.
- Update documentation whenever implementation decisions or API behavior change.

## Technical Standards

- Frontend: React with Vite.
- Backend: Node.js with Express.
- Use environment-based configuration.
- Keep all Instagram API credentials and publishing operations on the backend.
- Maintain clear separation between frontend presentation, backend business logic, and Meta API communication.
- Follow the existing repository structure unless a documented reason justifies changing it.

## Development and Testing Standards

- Follow Spec-Driven Development using the project's specifications, plans, and tasks.
- Clarify significant ambiguities before implementation.
- Implementation must satisfy the approved feature specification and acceptance criteria.
- Run relevant tests and build checks before considering a task complete.
- Do not claim a feature works without verification.
- Document manual testing when automated testing is insufficient.

## Scope Control

The V1 implementation should remain focused on the approved Instagram content publishing workflow.

- Single-image publishing with a caption.
- Backend-managed Instagram API integration.
- Explicitly configured mock mode for development and testing.
- No additional features unless approved through the specification process.

Potential future capabilities such as OAuth UI, multiple accounts, Reels, carousels, scheduling, analytics, and persistent publishing history must not be introduced without an approved scope change.

## Governance

- This constitution takes precedence over conflicting implementation preferences and development practices.
- Every feature specification, implementation plan, and task list must comply with these principles.
- Any proposed exception must include its justification and impact.
- Amendments require explicit project-team approval.
- When principles conflict, security and correctness take priority over convenience and implementation speed.

**Version**: 1.0.0-draft  
**Ratified**: Pending project-team approval  
**Last Amended**: 2026-12-09