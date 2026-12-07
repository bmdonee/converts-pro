# FileConvert.app — API Contract v1.2 (Frozen Frontend-Backend Specification)

- **Version:** `1.2` (Patched Multi-File, Archive Output & Tool Chaining Support)
- **Status:** Frozen for Backend Implementation (Stages B0–B11)
- **Base URL:** Configured on frontend via `NEXT_PUBLIC_API_BASE_URL` (default `/api` behind Caddy reverse proxy)
- **Authentication:** Cookie-based (`HttpOnly; Secure; SameSite=Lax`) guest session or registered user session, plus optional `X-Guest-Token` header fallback.

---

## 1. Response Envelopes

### Success Envelope
```json
{
  "requestId": "req_01J9XYZ...",
  "data": {}
}
```

### Error Envelope
```json
{
  "requestId": "req_01J9XYZ...",
  "error": {
    "code": "FILE_TOO_LARGE",
    "message": "Human-readable error description.",
    "details": {}
  }
}
```

---

## 2. Canonical Enums

### `JobState`
`created` | `uploading` | `uploaded` | `queued` | `processing` | `completed` | `failed` | `cancelled` | `expired`

### `ErrorCode`
`FILE_TOO_LARGE` | `UNSUPPORTED_FORMAT` | `INVALID_FILE_SIGNATURE` | `QUOTA_EXCEEDED` | `JOB_NOT_FOUND` | `JOB_EXPIRED` | `PROCESSING_FAILED` | `RATE_LIMITED` | `NETWORK_OR_CORS_BLOCKED`

---

## 3. Endpoints

### 3.1 `POST /v1/guest/sessions`
Issues or refreshes a signed anonymous session cookie/token.
- **Request:** `{}`
- **Response (`200`):**
```json
{
  "requestId": "req_1",
  "data": {
    "sessionId": "gst_uuid",
    "actorType": "guest",
    "expiresAt": "2026-11-22T09:00:00.000Z"
  }
}
```

### 3.2 `POST /v1/uploads/initiate`
Authorizes a single file upload for a specific `toolId`, validates tool eligibility, extension/MIME allowlist, file size (`<= 25 MB`), and daily quota, and returns a short-lived Cloudflare R2 presigned `PUT` URL.
- **Request:**
```json
{
  "toolId": "png-to-jpg",
  "filename": "screenshot.png",
  "sizeBytes": 1048576,
  "mimeType": "image/png"
}
```
- **Response (`200`):**
```json
{
  "requestId": "req_2",
  "data": {
    "uploadId": "upl_uuid",
    "presignedPutUrl": "https://<account>.r2.cloudflarestorage.com/...",
    "requiredHeaders": {
      "Content-Type": "image/png"
    },
    "expiresAt": "2026-11-21T10:30:00.000Z"
  }
}
```

### 3.3 Direct-to-R2 Upload (`PUT presignedPutUrl`)
The browser uploads raw file bytes directly to the private Cloudflare R2 bucket via `PUT` with `requiredHeaders`. File bytes never pass through Next.js or Fastify.

### 3.4 `POST /v1/uploads/{id}/complete`
Confirms upload completion. Fastify executes R2 `HeadObject`, checks actual byte size matches `max_file_bytes` and declared size, and marks the upload ready.
- **Request:** `{ "etag": "abc123", "sizeBytes": 1048576 }`
- **Response (`200`):**
```json
{
  "requestId": "req_3",
  "data": {
    "uploadId": "upl_uuid",
    "status": "uploaded",
    "sizeBytes": 1048576,
    "etag": "abc123",
    "expiresAt": "2026-11-21T10:30:00.000Z"
  }
}
```

### 3.5 `POST /v1/jobs`
Creates a conversion or OCR job. Supports:
1. Single or multi-file inputs via ordered `uploadIds: string[]` (1 to N, preserving exact user-selected sequence order).
2. Tool chaining via `sourceJobOutputId: string` (references an un-expired completed output without re-uploading bytes).
- **Request:**
```json
{
  "toolId": "images-to-pdf",
  "uploadIds": ["upl_1", "upl_2"],
  "settings": {
    "pageSize": "A4",
    "orientation": "AUTO",
    "margin": "SMALL",
    "stripMetadata": true
  },
  "idempotencyKey": "idem_01J9XYZ"
}
```
- **Response (`202 Accepted`):**
```json
{
  "requestId": "req_4",
  "data": {
    "jobId": "job_uuid",
    "status": "queued",
    "stage": "Queued for worker",
    "expiresAt": "2026-11-21T10:30:00.000Z"
  }
}
```

### 3.6 `GET /v1/jobs/{id}`
Polls job state, worker stage label, optional percentage progress (`number | null`), server-enforced `expiresAt`, outputs array, optional `.zip` archive output, and optional OCR `extractedText`.
- **Response (`200`):**
```json
{
  "requestId": "req_5",
  "data": {
    "jobId": "job_uuid",
    "toolId": "split-pdf",
    "status": "completed",
    "stage": "Completed",
    "progress": 100,
    "createdAt": "2026-11-21T09:30:00.000Z",
    "expiresAt": "2026-11-21T10:30:00.000Z",
    "originalTotalBytes": 2048000,
    "inputSummary": [
      {
        "uploadId": "upl_1",
        "filename": "report.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 2048000,
        "sequenceOrder": 1
      }
    ],
    "outputs": [
      {
        "outputId": "out_1",
        "uploadId": "upl_out_1",
        "filename": "report-part-1.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 640000,
        "sequenceOrder": 1,
        "isArchive": false
      }
    ],
    "archiveOutput": {
      "outputId": "out_zip",
      "filename": "report-split-pages.zip",
      "mimeType": "application/zip",
      "sizeBytes": 1920000,
      "sequenceOrder": 3,
      "isArchive": true
    }
  }
}
```

### 3.7 `GET /v1/jobs/{id}/download-url`
Authorizes ownership and `expiresAt > NOW()` and returns a short-lived presigned R2 `GET` URL (`Content-Disposition: attachment`). Returns `410 Gone` (`JOB_EXPIRED`) if expired.
- **Query:** `?outputId=<id>` OR `?archive=true`
- **Response (`200`):**
```json
{
  "requestId": "req_6",
  "data": {
    "downloadUrl": "https://<account>.r2.cloudflarestorage.com/...",
    "expiresAt": "2026-11-21T09:35:00.000Z",
    "filename": "report-part-1.pdf"
  }
}
```

### 3.8 `DELETE /v1/jobs/{id}`
Cancels active job if queued/processing and immediately deletes associated input/output R2 objects and clears `extracted_text`. Idempotent.
- **Response (`200`):**
```json
{
  "requestId": "req_7",
  "data": {
    "jobId": "job_uuid",
    "status": "cancelled",
    "deletedAt": "2026-11-21T09:32:00.000Z"
  }
}
```

### 3.9 `GET /v1/usage`
Returns server-calculated daily usage allowance and reset timestamp.
- **Response (`200`):**
```json
{
  "requestId": "req_8",
  "data": {
    "planId": "FREE",
    "actorType": "guest",
    "jobsUsed": 1,
    "dailyJobsLimit": 5,
    "bytesUsed": 1048576,
    "dailyBytesLimit": 262144000,
    "maxFileBytes": 26214400,
    "activeJobsCount": 0,
    "concurrencyLimit": 1,
    "resetAt": "2026-11-22T00:00:00.000Z"
  }
}
```

### 3.10 `GET /v1/me` (and Optional Auth Endpoints)
Returns authenticated profile or guest-safe anonymous summary (`authenticated: false`, `actorType: 'guest'`, `planId: 'FREE'`). Optional account endpoints: `POST /v1/auth/register`, `POST /v1/auth/login`, `POST /v1/auth/logout`.
