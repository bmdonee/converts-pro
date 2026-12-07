# FileConvert.app — Frontend Handoff & Contabo Deployment Guide

This guide explains how to open the exported frontend in VS Code, run it locally in mock mode, and connect it to the Fastify backend on a self-hosted Contabo VPS behind Caddy and Cloudflare R2.

---

## 1. Local Development Setup (VS Code)

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

By default, `.env.example` leaves variables empty (`""`), so the app automatically falls back to:
- `NEXT_PUBLIC_API_MODE` -> `"mock"`
- `NEXT_PUBLIC_API_BASE_URL` -> `"/api"`
- `NEXT_PUBLIC_SITE_URL` -> `"http://localhost:3000"`

In `mock` mode, the floating bottom-right **Demo State Switcher** (enabled when `ENABLE_MOCK_DEMO_TOOLBAR` is `true` in `src/config/brand.ts`) lets reviewers preview all 12 lifecycle states (`idle`, `drag-hover`, `selected`, `invalid`, `uploading`, `queued`, `processing`, `completed`, `failed`, `expired`, `quota-reached`, `network-blocked`) on any tool page.

### Quality Checks
```bash
npm run lint
npm run test
npm run build
```

---

## 2. Switching From Mock Mode to Live Fastify Backend

When the Fastify backend (`docs/API-CONTRACT.md` & `docs/OPENAPI.yaml` v1.2) is running:
1. Set `NEXT_PUBLIC_API_MODE="live"`.
2. Set `NEXT_PUBLIC_API_BASE_URL="/api"` (or `http://localhost:4000` for direct local API testing with CORS enabled).
3. Set `NEXT_PUBLIC_SITE_URL="https://your-production-domain.com"`.
4. Ensure `ENABLE_MOCK_DEMO_TOOLBAR` is only active in `mock` mode (it automatically hides when `NEXT_PUBLIC_API_MODE === "live"`).

`src/lib/api/client.ts` switches cleanly from `MockApiAdapter` to `ProductionHttpAdapter` with zero component code changes.

---

## 3. Production Build & Docker (Contabo VPS)

`next.config.ts` is configured with `output: 'standalone'` and strict security headers. Build the standalone container image with the included `Dockerfile`:

```bash
docker build \
  --build-arg NEXT_PUBLIC_SITE_URL=https://fileconvert.app \
  --build-arg NEXT_PUBLIC_API_MODE=live \
  --build-arg NEXT_PUBLIC_API_BASE_URL=/api \
  -t fileconvert-web:latest .
```

---

## 4. Caddy Reverse Proxy Routing

Configure Caddy on Contabo ports `80/443` so `/api/*` proxies to Fastify (`api:4000`) and all other traffic routes to Next.js (`web:3000`):

```caddyfile
fileconvert.app {
  encode zstd gzip

  handle_path /api/* {
    reverse_proxy api:4000
  }

  handle {
    reverse_proxy web:3000
  }
}
```

---

## 5. Cloudflare R2 Bucket CORS Policy

Direct browser `PUT` uploads and presigned `GET` downloads require explicit CORS rules on the private Cloudflare R2 bucket:

```json
[
  {
    "AllowedOrigins": [
      "https://fileconvert.app",
      "http://localhost:3000"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

If a client privacy extension or corporate firewall blocks cross-origin `PUT` requests to R2, `ProductionHttpAdapter.uploadToPresignedUrl()` catches the network error and surfaces `NETWORK_OR_CORS_BLOCKED` so the UI displays troubleshooting instructions without crashing.

---

## 6. Central Brand & Feature Flag Controls

All provisional branding and feature flags live in `src/config/brand.ts`:
- `BRAND_CONFIG.name`: Update once domain/trademark clearance is finalized.
- `FEATURE_FLAGS.ENABLE_SEARCHABLE_PDF`: `false` by default; keeps Tool #13 excluded from navigation, directory, and `sitemap.xml` until backend OCR PDF pipeline & license checks pass.
- `FEATURE_FLAGS.ENABLE_SPONSOR_SLOTS`: `false` by default; keeps zero-CLS `<SponsorSlot />` placeholders hidden until organic traffic validates monetization.
