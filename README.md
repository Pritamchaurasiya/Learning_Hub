# Learning Hub — Production-Ready AI-Powered E-Learning Platform

> **Status:** Phase 8 Complete (Production Ready + Observability)  
> **Version:** 1.0.1-PROD (Secured)  
> **CI:** [![Learning Hub CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

---

## 🚀 Quick Start

### Prerequisites

| Tool        | Version | Notes                              |
| ----------- | ------- | ---------------------------------- |
| Flutter SDK | 3.24+   | Windows/Web/Android                |
| Python      | 3.11+   | Backend runtime                    |
| Docker      | 24+     | Production deployment              |
| PostgreSQL  | 15+     | Database (or SQLite for local dev) |
| Redis       | 7+      | Caching, Celery, WebSockets        |

### Local Development

#### Backend (Django)

```bash
cd conductor
python -m venv venv
venv\Scripts\activate       # Windows
pip install -r requirements/base.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Backend runs at `http://localhost:8000`  
API docs at `http://localhost:8000/api/docs/` (Swagger UI)

#### Frontend (Flutter)

```bash
cd windows_app
flutter pub get
flutter run -d windows      # or -d chrome for web
```

### Optional: Redis Setup

Redis is **optional** but recommended for production. It enables:
- Distributed caching across multiple backend instances
- Scalable rate limiting
- WebSocket horizontal scaling (Socket.IO Redis adapter)

**Install Redis (Windows):**
```bash
# Using Chocolatey
choco install redis-64

# Or download from https://github.com/microsoftarchive/redis/releases
# Or use Docker: docker run -d -p 6379:6379 redis:alpine
```

**Enable Redis in backend:**
```bash
cd learninghub/backend
# Edit .env file:
REDIS_URL=redis://localhost:6379
REDIS_ENABLED=true
```

Without Redis, the system gracefully falls back to in-memory storage.

### Docker Deployment

```bash
docker-compose -f docker-compose.prod.yml up --build -d
```

Access at `http://localhost`. Admin at `http://localhost/admin/`.

---

## 🏗️ Architecture

```
windows_app/
├── conductor/              # Django Backend (DRF + Channels + Celery)
│   ├── apps/
│   │   ├── ai_engine/      # 96 AI/ML modules (Gemini, RAG, Knowledge Graph)
│   │   ├── courses/        # Course CRUD, enrollment, content
│   │   ├── gamification/   # XP, badges, streaks, guilds, leaderboard
│   │   ├── payments/       # Razorpay integration, subscriptions
│   │   ├── users/          # Auth, JWT, profiles
│   │   └── ...             # 14 Django apps total
│   ├── config/             # Settings, URLs, ASGI/WSGI
│   └── Dockerfile
├── windows_app/            # Flutter Frontend (Clean Architecture)
│   ├── lib/
│   │   ├── core/           # Services, providers, theme, DI
│   │   ├── features/       # 28 feature modules
│   │   └── shared/         # Reusable widgets
│   └── test/
└── .github/workflows/      # CI/CD Pipeline
```

| Layer         | Technology                      | Key Features                                                 |
| ------------- | ------------------------------- | ------------------------------------------------------------ |
| **Frontend**  | Flutter (Dart)                  | Riverpod state management, Clean Architecture, responsive UI |
| **Backend**   | Django Rest Framework           | JWT Auth, Celery Task Queue, WebSocket (Channels)            |
| **AI Engine** | Google Gemini + 96 ML Modules   | Tutoring, RAG, Knowledge Graph, Causal Inference, Guardrails |
| **Infra**     | Docker + Nginx + GitHub Actions | Multi-stage builds, CI/CD, reverse proxy, secure headers     |

---

## 🌟 Key Features

- **AI Tutor Chat** — Real-time context-aware tutoring with streaming, markdown, and code review
- **Gamification** — XP, Levels, Badges, Streaks, Guilds, and Live Leaderboards
- **DSA Lab** — Sandboxed code execution environment
- **Knowledge Graph** — Visual concept mapping with prerequisite tracking
- **Adaptive Learning** — AI-powered skill assessment and personalized learning paths
- **Discussion Forums** — Threaded discussions with AI-generated summaries
- **God Mode Admin** — Custom admin dashboard with backend health monitoring
- **Observability** — Prometheus/Grafana stack for real-time monitoring

---

## 📡 API Documentation

Interactive API docs available at `/api/docs/` (Swagger UI).

**Key Endpoints:**

| Prefix                   | Description                 |
| ------------------------ | --------------------------- |
| `/api/v1/auth/`          | Authentication (JWT)        |
| `/api/v1/courses/`       | Course CRUD & enrollment    |
| `/api/v1/ai/`            | AI Engine (50+ endpoints)   |
| `/api/v1/gamification/`  | XP, badges, leaderboard     |
| `/api/v1/payments/`      | Subscriptions & webhooks    |
| `/api/v1/notifications/` | Push & in-app notifications |
| `/health/`               | Health check                |
| `/health/deep/`          | Deep health (DB + Redis)    |

**Additional Documentation:**
- [Session Management Architecture](windows_app/docs/SESSION_MANAGEMENT.md) - Token refresh, session expiry handling, and authentication flow

---

## 🧪 Testing

The GitHub Actions CI workflow runs the frontend, Node backend, Django backend,
security, infrastructure, and browser E2E checks on pull requests targeting
`main` or `develop`. CI provisions PostgreSQL and Redis for the backend suites.

Run the relevant checks locally before opening a pull request:

```bash
# Frontend
(
  cd learninghub
  npm ci
  npm run typecheck
  npm run test:coverage
  npm run build
)

# Node backend (requires PostgreSQL and Redis for integration tests)
(
  cd learninghub/backend
  npm ci
  npx prisma generate
  npm test
)

# Django backend (run from the conductor directory)
(
  cd conductor
  pip install -r requirements/base.txt
  pip install pytest-cov pytest-asyncio pytest-django ruff
  ruff check .
  python manage.py check
  python manage.py migrate
  pytest --cov=. --cov-report=term
)

# Tutor app
(
  cd tutor
  npm ci
  npm run check
  npm test
  npm run build
)
```

---

## 📦 CI/CD

The authoritative pipeline is `.github/workflows/ci.yml`. It runs on pushes to
`main`/`develop` and on pull requests targeting those branches. Pull request
checks cover the frontend build, Node and Django backend checks/tests, security
scanning, Helm linting, and browser E2E tests. Failures and logs appear in the
pull request's **Checks** tab; use review comments for requested changes and
push follow-up commits to the same branch.

Use this contribution flow:

1. Start from the latest `main` and create a focused branch, such as
   `feat/course-search` or `fix/login-timeout`.
2. Push the branch and open a pull request targeting `main`. Describe the
   change, test it, and note any deployment or configuration impact.
3. Address review comments, push updates, and wait for all required checks and
   approvals before merging. Do not merge with failing or pending checks.
4. A merge to `main` triggers the production Cloudflare Pages deployment after
   CI succeeds. The deploy workflow reuses the tested build and smoke-tests the
   deployed assets and API.

To enforce this process on GitHub, protect `main` in repository settings:
require pull requests, required reviews, and the passing CI status checks;
disable force pushes and branch deletion. This workflow cannot verify whether
those repository-level rules are currently enabled.

---

_Built with ❤️ by Learning Hub Team — Powered by Antigravity AI Engine_
