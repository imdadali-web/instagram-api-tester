# Social Media Management Platform — Project Constitution

## Core Principles

### 1. Simplicity First

- Build features required by the approved V1/V2 scope without speculative over-engineering.
- Prefer simple, maintainable solutions (such as embedded SQLite for V2 persistence) over unnecessary external infrastructure.
- Keep abstractions focused on concrete provider and repository boundaries.
- Do not implement future features (such as scheduling, analytics, AI captions, or ads) without an approved specification.

### 2. Security by Design

- Instagram and Facebook access tokens must remain exclusively on the backend and be encrypted at rest (`AES-256-GCM`).
- Store master secrets, encryption keys, and admin credentials in environment variables; never hardcode or commit secrets.
- Enforce single-admin workspace authentication, OAuth CSRF `state` verification, and account ownership checks before publishing.
- Never expose access tokens in frontend responses, logs, error messages, or Git history.
- Maintain `.env.example` with placeholder values only.
- Validate and sanitize incoming user input at the backend boundary.

### 3. API Contract Compliance

- Follow official Meta Instagram Graph API and Facebook Graph API documentation; never implement unofficial automation or password-based connections.
- Keep Facebook Page tokens and Instagram tokens strictly distinct rather than treating them as interchangeable.
- Keep API requests, parameters, and response handling consistent with documented platform contracts.
- Keep API configuration, including the Graph API version, centralized.
- Handle external API errors, expired tokens, and unexpected responses explicitly.
- Do not assume that a successful media-container creation means publishing has succeeded.

### 4. Reliability and Error Handling

- Validate required inputs against the selected platform's rules before initiating publishing operations.
- Handle multi-stage publishing (such as Instagram container creation and publication) as separate observable stages.
- Return clear, actionable error messages without exposing sensitive information.
- Prevent mock-mode behavior from being mistaken for real social media publishing.
- Never report publishing success unless the publishing operation has actually succeeded.

### 5. Testability and Maintainability

- Keep frontend presentation, backend business logic, persistence repositories, and platform providers separated.
- Use modular code with clear naming and consistent conventions.
- Test authentication, encryption, validation, error-handling, provider publishing, history persistence, and V1 regression scenarios.
- Preserve existing working functionality when refactoring incrementally.
- Update documentation whenever architecture, permissions, schema, or API behavior change.

## Technical Standards

- Frontend: React with Vite, Tailwind CSS, and client routing.
- Backend: Node.js with Express and embedded SQLite persistence.
- Use environment-based configuration.
- Keep all platform API credentials, encryption keys, and publishing operations on the backend.
- Follow the existing repository structure unless a documented reason justifies changing it.

## Development and Testing Standards

- Follow Spec-Driven Development using the project's specifications, plans, and tasks.
- Clarify significant ambiguities before implementation.
- Implementation must satisfy the approved feature specification and acceptance criteria.
- Run relevant tests and build checks before considering a task complete.
- Do not claim a feature works without verification, and never fabricate live Meta connections when App credentials or App Review are unavailable.
- Document manual testing and external Meta App Review prerequisites clearly.

## Scope Control

The approved V2 Multi-Platform Social Media Management scope covers:

- Provider-based architecture for Instagram Professional accounts (Business/Creator) and Facebook Pages (extensible to future platforms).
- Official Meta OAuth connection/disconnection, encrypted backend token storage, and single-admin shared workspace authentication.
- Platform-specific post composition, validation, preview, and single-target publishing.
- Persistent read-only publishing history and sanitized operation logs.
- Preserved V1 Instagram publishing workflow and explicit Mock Mode.

Out-of-scope capabilities such as automated scheduling, analytics/engagement reporting, AI caption generation, paid ads, and personal Instagram publishing must not be introduced without an approved scope change.

## Governance

- This constitution takes precedence over conflicting implementation preferences and development practices.
- Every feature specification, implementation plan, and task list must comply with these principles.
- Any proposed exception must include its justification and impact.
- Amendments require explicit project-team approval.
- When principles conflict, security and correctness take priority over convenience and implementation speed.

**Version**: 2.0.0  
**Ratified**: 2026-12-09 (V2 Multi-Platform Scope Amendment)  
**Last Amended**: 2026-12-09
