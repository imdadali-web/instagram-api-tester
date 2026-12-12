# API Contracts: `/api/scheduled-posts`

All endpoints require an authenticated admin session cookie (`requireAdminAuth`). Mutating endpoints (`POST`, `PATCH`) also enforce `csrfGuard` (`X-Requested-With: XMLHttpRequest`).

## Endpoints

### 1. List Scheduled Posts (`GET /api/scheduled-posts`)
Query parameters (all optional):
- `start`: ISO-8601 UTC start bound (`scheduled_at >= start`)
- `end`: ISO-8601 UTC end bound (`scheduled_at <= end`)
- `accountId`: Connected account ID filter
- `platform`: `facebook_page` | `instagram`
- `status`: `pending` | `processing` | `published` | `failed` | `cancelled`
- `limit` (1–500, default 200), `offset` (default 0)

Response `200`:
```json
{
  "success": true,
  "data": {
    "scheduledPosts": [
      {
        "id": "uuid",
        "workspaceId": "default",
        "accountId": "uuid",
        "platform": "facebook_page",
        "accountLabel": "Ads4Ai",
        "postType": "image_upload",
        "caption": "...",
        "mediaId": "uuid",
        "imageUrl": null,
        "mediaReference": "...",
        "previewUrl": "/api/media/<id>/content",
        "scheduledAt": "2099-05-10T10:00:00.000Z",
        "status": "pending",
        "publishedAt": null,
        "historyId": null,
        "publishedMediaId": null,
        "errorMessage": null,
        "retryCount": 0,
        "maxRetries": 2,
        "nextRetryAt": null,
        "createdAt": "...",
        "updatedAt": "..."
      }
    ]
  }
}
```

### 2. Get Scheduled Post Details (`GET /api/scheduled-posts/:id`)
Response `200`:
```json
{
  "success": true,
  "data": {
    "scheduledPost": { "...": "..." },
    "historyRecord": { "...": "..." },
    "logs": []
  }
}
```
Errors: `404 SCHEDULED_POST_NOT_FOUND`.

### 3. Create Scheduled Post (`POST /api/scheduled-posts`)
Body:
```json
{
  "accountId": "uuid",
  "caption": "Optional depending on platform",
  "mediaId": "uuid-optional",
  "imageUrl": "https://...-optional",
  "scheduledAt": "2099-05-10T15:30:00+05:30"
}
```
Response `201`: `{ "success": true, "data": { "scheduledPost": { ... } } }`  
Errors: `400 VALIDATION_ERROR`, `404 ACCOUNT_NOT_FOUND`, `400 ACCOUNT_NOT_ACTIVE`, `400 MOCK_ACCOUNT_IN_LIVE_MODE`, `400 MEDIA_NOT_FOUND`, `400 PUBLIC_HTTPS_STORAGE_REQUIRED`.

### 4. Update / Reschedule Pending Post (`PATCH /api/scheduled-posts/:id`)
Body: Optional subset `{ "accountId", "caption", "mediaId", "imageUrl", "scheduledAt" }`.  
Response `200`: `{ "success": true, "data": { "scheduledPost": { ... } } }`  
Errors: `404 SCHEDULED_POST_NOT_FOUND`, `409 SCHEDULED_POST_LOCKED` (non-`pending`), plus validation errors.

### 5. Cancel Pending Scheduled Post (`POST /api/scheduled-posts/:id/cancel`)
Response `200`: `{ "success": true, "data": { "scheduledPost": { "status": "cancelled", ... } } }`  
Errors: `404 SCHEDULED_POST_NOT_FOUND`, `409 SCHEDULED_POST_LOCKED`.

### 6. Retry Failed Scheduled Post (`POST /api/scheduled-posts/:id/retry`)
Body (optional): `{ "scheduledAt": "2099-05-12T10:00:00Z" }` (defaults to immediate retry).  
Response `200`: `{ "success": true, "data": { "scheduledPost": { "status": "pending", ... } } }`  
Errors: `404 SCHEDULED_POST_NOT_FOUND`, `400 INVALID_SCHEDULED_STATE` (non-`failed`), plus validation checks.
