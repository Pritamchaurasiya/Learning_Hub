# LEARNINGHUB — ARCHITECTURE SOURCE OF TRUTH (CANONICAL V1.0)

> **Document Classification:** Ground Truth Architecture & System Inventory  
> **Repository:** `https://github.com/Pritamchaurasiya/Learning_Hub`  
> **Live Site:** `https://learninghub-385.pages.dev/`  
> **Authoritative Date:** October 2026  
> **Verification Status:** Empirically Verified via Codebase Inspection, Process Logs, and Network Topology

---

## 1. EXECUTIVE SOURCE OF TRUTH SUMMARY

The LearningHub platform consists of a multi-runtime hybrid topology resulting from project evolution. This document establishes the strict runtime boundaries between active production systems, unmounted legacy code, and optional edge stubs.

| Tier | Component | Directory Path | Active Technology | Port / Gateway | Production Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Frontend** | React SPA | `learninghub/` | React 18, Vite 7, TypeScript 5.9, Tailwind CSS 3.4 | 3000 (Dev) / 80 (Docker) / Cloudflare Pages | **AUTHORITATIVE** |
| **API Gateway** | Express Hub | `learninghub/backend/` | Node 22, Express 5.2, TypeScript 5, Prisma 6.19 | 5000 (Proxied via `/api/`) | **AUTHORITATIVE** |
| **Realtime / ML**| Conductor Engine | `conductor/` | Python 3.12+, Django 5, Daphne ASGI, Celery 5.4 | 8000 (Proxied via `/ws/`, `/admin/`) | **AUTHORITATIVE** |
| **Guided Practice** | Studio App | `tutor/` | Next.js 15.5, React 19.3, Tailwind CSS 4 | Static export at `/studio` (`dist/studio`) | **AUTHORITATIVE** |
| **Desktop Client**| Flutter App | `windows_app/` | Flutter 3.x, Dart | Native Windows/Android client | **CONSUMER** |
| **Alternate Backend** | Django Backend | `learninghub/django_backend/`| Django 5.0, DRF (11-app modular) | Unmounted in Compose & Bat files | **UNDEPLOYED / LEGACY** |
| **Edge Stubs** | Workers Backend | `learninghub/workers-backend/`| Cloudflare Workers, Neon Serverless | Edge URL (Partially stubbed) | **OPTIONAL EDGE** |
| **Database** | PostgreSQL | Docker `db` container | PostgreSQL 16 with `pgvector` extension | 5432 | **AUTHORITATIVE** |
| **Cache & Queue**| Redis | Docker `redis` container | Redis 7.2 Alpine | 6379 | **AUTHORITATIVE** |

---

## 2. PRODUCTION FRONTEND

- **Root Directory:** `learninghub/`
- **Source Root:** `learninghub/src/`
- **Build System:** Vite 7.3.8 (`vite.config.ts`) with Rollup granular chunk splitting, DM Sans font preloading, and WebP logo assets.
- **Entry Points:** `index.html` (SEO, SVG favicon, theme-color `#5543db`, theme Anti-FOUC script), `src/main.tsx` (`motionTokens.css`, `welcome.css`, `index.css`, `LazyMotion`), `src/App.tsx`.
- **State Management:** Zustand 5.1.0 (`src/stores/useStore.ts`) with custom localStorage partialize serializer to protect against QuotaExceededError during active assessments.
- **Client Routing:** React Router v7.18.8 with 50+ routes and View Transitions (`src/hooks/useViewTransitionNavigate.ts`). Multi-tiered error boundary containment (`ErrorBoundary`, `SectionErrorBoundary`, `LazyRoute`).
- **Media, Sandbox & Streaming:** Reusable accessible `VideoPlayer` (`src/components/video/VideoPlayer.tsx` — sanitized URLs, quality selector, clickable chapters, synced VTT transcript, HLS native fallback) paired with manifest-authorized HTTP `Range` (`206 Partial Content`, fail-closed) backend route `GET /api/v1/media/stream/:assetId`, interactive landing `ProductShowcase` + lazy 12s clip (`public/showcase/learninghub-showcase.{mp4,vtt}`), and opaque-origin CSP-isolated JS sandbox (`src/utils/sandboxRunner.ts`, used by both `LessonPlayerPage` and `WasmSandboxService`).
- **PWA Service Worker:** `vite-plugin-pwa` with Workbox precaching the offline app shell (`sw.js`) and runtime caching for hashed JS and static images (excluding showcase videos and `/api/*`).
- **Quality & Budgets:** `scripts/check-styles.mjs` enforces style recovery fault-injection, `320/375/768/1024/1440/1920px` overflow guards, and a `340 KB` Home JS gzip budget; `lighthouserc.json` defines Lighthouse CI score thresholds; `e2e/next-level.spec.ts` exercises showcase labs, lazy reel, and mobile practice.
- **Live Deployment:** Cloudflare Pages at `https://learninghub-385.pages.dev/` with `learninghub/public/_redirects` (`/* /index.html 200`).

---

## 3. PRODUCTION API & GATEWAY

- **Reverse Proxy Layer:** Nginx (`learninghub/nginx.conf`)
  - `/api/` -> `http://express_backend:5000` (Core REST API)
  - `/socket.io/` -> `http://express_backend:5000` (WebSockets)
  - `/uploads/` -> `http://express_backend:5000` (Guarded static uploads via `uploadsGuard.ts`: strict allowlist of `avatars`, `courses`, `images`, `thumbnails`; blocks `videos/*`, `manifest.json`, `documents`, `tests`, dotfiles, and encoded traversals with `403`/`400` and `no-store`)
  - `/ws/` -> `http://django_backend:8000` (Django Daphne ASGI WebSockets)
  - `/admin/`, `/god-admin/` -> `http://django_backend:8000` (Django Administration)
- **Primary API Server:** `learninghub/backend/src/server.ts`
  - Express 5 with body limits (256KB default, 2MB AI, 10MB media).
  - CSRF protection via session-bound HMAC tokens (`/api/v1/csrf-token`).
  - Auth rate limiting (5 req / 15m), general rate limiting (200 req / 15m), dedicated media stream limiter (1200 req / 15m after `optionalAuth`).
  - 45+ mounted v1 domain routes under `/api/v1/*`.

---

## 4. PRODUCTION BACKENDS & SERVICES

### 4.1 Node.js / Express Core Backend (`learninghub/backend/`)
- Handles primary student and teacher workflows:
  - Authentication (Dual-token delivery: HttpOnly cookies + JSON body for mobile compatibility).
  - Test A+ Exam Engine (Atomic transactions, question shuffling, options stripping, Certainty-Based Marking).
  - Question Bank, Bookmarks, Topic Mastery, Revision (FSRS algorithm).
  - Course enrollments, payments (Stripe backend SDK integration).
  - Upload hardening (`FileUploadService` magic-byte verification, ZIP EOCD/CD parsing for OOXML, origin-validated `deleteFile`, `LocalDiskProvider` symlink/ancestor containment).
  - AI Generation pipelines (Google Gemini, Groq, OpenRouter).

### 4.2 Django Conductor Backend (`conductor/`)
- Handles system infrastructure and background computations:
  - Celery 5.4 distributed worker for heavy async computation.
  - Daphne ASGI handling `/ws/` real-time classroom communication.
  - Django Admin and God-Mode administrative consoles.
  - Serves static Flutter Web bundle from `staticfiles/flutter`.

---

## 5. DATABASE & STORAGE LAYER

- **Authoritative Database:** PostgreSQL 16 with `pgvector` extension enabled.
- **ORM (Node.js):** Prisma 6.19.3 (`learninghub/backend/prisma/schema.prisma`).
  - 2,405 lines defining 50+ models.
  - Strict database constraints: `TestResult @@unique([userId, testId, attemptNumber])`, `TestAttemptAnswer @@unique([testResultId, questionId])`.
  - Migration deployment: `prisma migrate deploy`.
- **In-Memory Cache & Message Broker:** Redis 7.2 Alpine.
  - Distributed caching via `learninghub/backend/src/services/CacheService.ts`.
  - Socket.IO Redis pub/sub adapter.
  - Access token revocation blacklist (`bl:token:<hash>`).
- **Object Storage:** Local filesystem (`/uploads/`) with S3 / Cloudflare R2 presigned client (`@aws-sdk/client-s3`).

---

## 6. EXTERNAL PROVIDERS & SERVICES

- **AI Providers:**
  - Google Gemini API (`@google/generative-ai`): Primary AI tutor, question generation, and subjective rubric grading.
  - Groq & OpenRouter: Fallback AI inference endpoints.
- **Payments:** Stripe (`stripe` Node SDK on backend; unused frontend `@stripe/*` packages removed). Webhooks verified with signature checking.
- **Observability:**
  - Sentry (`@sentry/node`, `@sentry/react`): Error monitoring and profiling.
  - Native Core Web Vitals reporter (`src/utils/vitals.ts`) with optional consent-gated `VITE_VITALS_ENDPOINT` beacon.
  - Prometheus & Grafana: Scrapes `/metrics` from Express and Django Prometheus middleware.
- **CDN / Hosting:** Cloudflare Pages (Frontend SPA).

---

## 7. RESOLUTION OF CODE DUPLICATION & UNMOUNTED SUBSYSTEMS

1. **`learninghub/django_backend/`:**
   - **Resolution:** Marked as **LEGACY / PARALLEL ARCHITECTURE**. Do not run in production. Production Django execution is consolidated in `conductor/`.
2. **`learninghub/workers-backend/`:**
   - **Resolution:** Marked as **EXPERIMENTAL EDGE PROTOTYPE**. The primary API gateway is Express (`learninghub/backend/`). Edge workers must not receive production traffic until stubs are implemented.
3. **Frontend Fallback Mock Data:**
   - Services contain hardcoded fallbacks (`FALLBACK_COURSES`, `FALLBACK_TESTS`, `FALLBACK_LEADERBOARD`) designed to enable offline resilience. They must only activate when network requests fail and must never masquerade as verified server state during online mode.
