# Data Model: Direct Media File Upload & Publishing

**Feature**: `003-direct-media-upload`  
**Date**: 2026-12-09  
**Persistence**: Extends the existing SQLite database (`backend/src/db/database.js`).

---

## 1. New & Extended Entities

### 1.1 `MediaStorageConfiguration` (Server Environment State)
Loaded in `backend/src/config/env.js`. Never serialized in full to the client (only safe non-secret limits/capabilities exposed via `GET /api/media/config`).

| Field | Type | Default | Description / Rules |
| :--- | :--- | :--- | :--- |
| `mediaStorageProvider` | `"local" \| "s3" \| "cloudinary"` | `"local"` | Active storage backend (`MEDIA_STORAGE_PROVIDER`) |
| `mediaMaxSizeMb` | `number` | `8` | Maximum allowed image size in MB (`MEDIA_MAX_SIZE_MB`, `1..25`) |
| `mediaLocalDir` | `string` | `./uploads/media` | Private directory for local storage (`MEDIA_LOCAL_DIR`, gitignored) |
| `mediaPublicBaseUrl` | `string \| null` | `null` | Optional public HTTPS base URL (`MEDIA_PUBLIC_BASE_URL`) if serving behind an HTTPS tunnel/CDN |
| `mediaTempTtlHours` | `number` | `24` | Hours before abandoned `'temporary'` uploads are cleaned up (`MEDIA_TEMP_TTL_HOURS`) |

---

### 1.2 `UploadedMedia` (`uploaded_media` SQLite Table)
Tracks validated uploaded images managed by the server.

| Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `TEXT` | Primary Key (UUID) | Public-safe opaque media identifier |
| `workspaceId` | `TEXT` | `NOT NULL`, default `'default'` | Workspace ownership scope |
| `storageProvider` | `TEXT` | `NOT NULL`, enum `("local", "s3", "cloudinary")` | Provider that stored the object |
| `storageKey` | `TEXT` | `NOT NULL` | Server-generated safe filename/object key (e.g., `<uuid>.jpg`); **never** returned to clients |
| `storedFilename` | `TEXT` | `NOT NULL` | Unique generated filename (`<uuid>.<ext>`); never user-provided |
| `originalFilename` | `TEXT` | `NOT NULL` | Sanitized display label only (`path.basename` stripped); never used for storage paths |
| `mimeType` | `TEXT` | `NOT NULL`, enum `("image/jpeg", "image/png")` | Verified MIME + magic-byte signature |
| `byteSize` | `INTEGER` | `NOT NULL`, `> 0` | Exact uploaded byte count |
| `previewUrl` | `TEXT` | `NOT NULL` | Controlled authenticated preview path (`/api/media/<id>/content`) or public URL |
| `publicUrl` | `TEXT` | Nullable | Publicly reachable HTTPS URL when provided by storage provider; `null` for private local storage |
| `isPublicHttps` | `INTEGER` (`0 \| 1`) | `NOT NULL`, default `0` | `1` only when `publicUrl` is non-localhost `https://` |
| `status` | `TEXT` | `NOT NULL`, enum `("temporary", "published", "deleted")` | Retention lifecycle state |
| `createdAt` | `TEXT` | `NOT NULL` (ISO-8601) | Upload timestamp |
| `updatedAt` | `TEXT` | `NOT NULL` (ISO-8601) | Last status transition timestamp |

---

### 1.3 `PostSubmission` (Extended Inbound Publishing Payload)
Extends existing `002` `PostSubmission` in `backend/src/services/publishService.js`:

| Field | Type | Required | Rules |
| :--- | :--- | :--- | :--- |
| `accountId` | `TEXT` | Yes | Must resolve to active owned `ConnectedAccount` |
| `mediaId` | `TEXT` | Conditional | Optional UUID of an active (`status !== 'deleted'`) `UploadedMedia` owned by workspace; mutually exclusive with `imageUrl` and `imageFile` |
| `imageUrl` | `string` | Conditional | Optional valid `http:`/`https:` URL (when using secondary Manual URL toggle) |
| `imageFile` | `Buffer` | Conditional | Legacy inline multipart upload for backward compatibility |
| `caption` | `string` | Conditional | `instagram`: optional (`0..2200` chars). `facebook_page`: optional when media attached (`0..63206`), required for text-only |

---

### 1.4 `PublishingHistoryRecord` (Extended Column)
Adds optional link to `uploaded_media`:

| New Field | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `mediaId` | `TEXT` | Nullable, FK → `uploaded_media.id` (`ON DELETE SET NULL`) | Links published history entry back to uploaded media record when `mediaId` was used |

---

## 2. Uploaded Media Lifecycle State Transitions

```text
[Client selects/drops file]
   |
   | POST /api/media/upload (auth + CSRF + size/ext/MIME/magic-bytes check)
   |--(validation/storage error)--> [Cleanup partial file] --> [400/500 Error; no DB row]
   v
[temporary] (stored via active MediaStorageProvider; previewable via /api/media/:id/content)
   |
   |-- User clicks Remove / Replace / TTL expires --> DELETE /api/media/:id --> [deleted] (file removed from storage)
   |
   |-- User publishes post (POST /api/posts/publish with mediaId):
         |--(Instagram Live & isPublicHttps === 0)--> [400 PUBLIC_HTTPS_STORAGE_REQUIRED] (remains temporary)
         |--(Publish fails upstream)-----------------> [History: failed] (remains temporary for retry or user removal)
         |--(Publish succeeds - Mock or Live)--------> [published] (file retained for history/audit)
```
