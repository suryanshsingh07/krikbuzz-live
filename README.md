# Krikbuzz Live

Real-time, mobile-first cricket match centre with live ball-by-ball WebSocket updates, over predictions, moderated fan chat, and grounded AI commentary/Q&A (using fictional teams and players — **Coastal Strikers** vs **Highland Rovers**).

## Project Structure

`backend/` and `frontend/` are standalone npm packages, each with its own `package.json`, `package-lock.json`, `node_modules/`, and `.env` / `.env.example`.

```text
krikbuzz-live/
├─ backend/
│  ├─ .env.example       # Backend environment template
│  ├─ src/
│  │  ├─ index.ts        # HTTP server + graceful shutdown
│  │  ├─ app.ts          # Express app, API routes, static frontend serve
│  │  ├─ config.ts       # Zod-validated env config (loads backend/.env)
│  │  ├─ db/             # Postgres pool, migrations/, seed.ts
│  │  ├─ middleware/     # auth, roles, rateLimit, validate, error
│  │  ├─ modules/        # auth (Phase 1); matches, predictions, chat, ask, admin (planned)
│  │  ├─ engine/         # simulator, script, scoreboard, scheduler (Phase 2)
│  │  ├─ realtime/       # hub, replay, pubsub (Phase 3 / Phase 8)
│  │  └─ ai/             # llm, commentary, ask, moderation, summary (Phase 6)
│  ├─ tests/             # contract/, unit/, load/
│  ├─ package-lock.json
│  └─ package.json
├─ frontend/
│  ├─ .env.example       # Frontend Vite environment template
│  ├─ src/
│  │  ├─ main.tsx, App.tsx
│  │  └─ styles/         # tokens.css, global.css
│  ├─ index.html
│  ├─ vite.config.ts     # Proxies /api and /ws to localhost:3000 in dev
│  ├─ package-lock.json
│  └─ package.json
├─ docker-compose.yml    # Local PostgreSQL 16 + Redis 7
├─ .gitignore
└─ README.md
```

## Current Phase Status

- **Phase 1 (Done)**: Workspace scaffold, Postgres schema (`001_initial.sql`), partial unique index enforcing a single `superadmin`, `superadmin` / `admin` / `demo` match seed script, auth & role middleware, sliding-window rate limiter, `GET /api/health`, `POST /api/auth/signup`, `POST /api/auth/login`, JSON 404 for unknown `/api/*`, minimal frontend shell, contract & unit tests.
- **Phase 2 (Next)**: Match engine, deterministic T20 script, pure scoreboard reducer, simulator, DB-backed scheduler, `GET /api/matches`, `GET /api/matches/:id/balls`, admin `POST /api/matches/:id/simulate`.
- **Phases 3–9 (Planned)**: WebSocket fan-out/replay + load test, predictions & leaderboard, chat & moderation, AI commentary/Ask/summary, `/admin` panel & full UI polish, Redis two-instance scaling, PWA/push/voice bonus.

## Architecture Overview

```mermaid
flowchart LR
  Client["Browser (React + Vite)"] -->|"HTTP /api/*"| Express["Node + Express (single process)"]
  Client -.->|"WS /ws?matchId=&since= (Phase 3)"| Express
  Express -->|"Serves built dist/"| Client
  Express --> PG[("PostgreSQL")]
  Express -.->|"Pub/Sub, locks, rate limits (Phase 8)"| Redis[("Redis (optional)")]
  Express -.->|"Batched commentary, Ask, moderation (Phase 6)"| LLM["LLM (Gemini / Groq)"]
```

## Local Setup

### Prerequisites
- Node.js `>= 20` (tested on `v22.15.1` and npm `10.9.2`)
- PostgreSQL 16 (and optional Redis 7 for Phase 8 multi-instance scaling)

### 1. Configure Environment Files

Copy each package's template to `.env`:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

On Windows PowerShell:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Edit `backend/.env` with your `DATABASE_URL`, a strong `JWT_SECRET`, and your `SUPERADMIN_*` / `ADMIN_*` credentials.

### 2. Install Dependencies

Install inside each package separately:

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3. Start PostgreSQL (and optional Redis)

If Docker is installed:

```bash
docker compose up -d
```

Otherwise, point `DATABASE_URL` in `backend/.env` to any running PostgreSQL database (local or hosted).

### 4. Seed & Run

```bash
# Run migrations and seed superadmin, admin, and the demo match
cd backend && npm run seed

# Terminal 1: backend (http://localhost:3000)
cd backend && npm run dev

# Terminal 2: frontend (http://localhost:5173, proxies /api and /ws to :3000)
cd frontend && npm run dev
```

### Production Build (single Node process)

```bash
cd frontend && npm run build
cd ../backend && npm run build && npm start
```

Express serves the API under `/api/*`, returns JSON `404` for unknown `/api/*` routes, and serves `frontend/dist/index.html` for client routes.

### Tests & Typecheck

```bash
cd backend && npm run typecheck && npm test
cd ../frontend && npm run typecheck
```

When `DATABASE_URL` is set in `backend/.env`, Postgres integration tests in `backend/tests/contract/auth.test.ts` run automatically; without it, those 3 DB tests are skipped.

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP/WebSocket server port |
| `NODE_ENV` | `development` | `development` \| `production` \| `test` |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed origin(s) in production (comma-separated) |
| `TRUST_PROXY` | `false` | Set `true` behind a reverse proxy for accurate client IP rate limiting |
| `DATABASE_URL` | _(required in runtime)_ | PostgreSQL connection string |
| `REDIS_URL` | _(empty)_ | Optional Redis URL (for Phase 8 pub/sub, locks, rate limits, leaderboard) |
| `JWT_SECRET` | _(dev fallback only)_ | Secret for signing JWTs (min 16 chars; required in production) |
| `JWT_EXPIRES_IN` | `24h` | JWT expiry duration |
| `SUPERADMIN_EMAIL` | _(optional)_ | Email for the single seeded `superadmin` |
| `SUPERADMIN_PASSWORD` | _(optional)_ | Password (min 8 chars) for seeded `superadmin` |
| `SUPERADMIN_NAME` | `Chief Scorer` | Display name for seeded `superadmin` |
| `ADMIN_EMAIL` | _(optional)_ | Email for the seeded `admin` |
| `ADMIN_PASSWORD` | _(optional)_ | Password (min 8 chars) for seeded `admin` |
| `ADMIN_NAME` | `Match Admin` | Display name for seeded `admin` |
| `DEMO_BALL_INTERVAL_MS` | `2500` | Interval between balls on the `demo` match (Phase 2) |
| `LLM_PROVIDER` | `none` | `gemini` \| `groq` \| `none` (Phase 6) |
| `LLM_MODEL` | _(empty)_ | Model ID for the chosen provider (Phase 6) |
| `LLM_TIMEOUT_MS` | `6000` | Timeout before falling back to local template/check |
| `GEMINI_API_KEY` | _(empty)_ | Google Gemini API key |
| `GROQ_API_KEY` | _(empty)_ | Groq API key |

### Frontend (`frontend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | _(empty)_ | Leave empty to use same-origin / Vite proxy |
| `VITE_WS_BASE_URL` | _(empty)_ | Leave empty to derive WS URL from current origin |

## Admin & Superadmin Setup

- `superadmin` and `admin` accounts are seeded on server boot (or via `cd backend && npm run seed`) from `SUPERADMIN_*` and `ADMIN_*` in `backend/.env`.
- PostgreSQL enforces **at most one `superadmin`** via a partial unique index: `UNIQUE (role) WHERE role = 'superadmin'`.
- Public signup (`POST /api/auth/signup`) strips any `role` field and always creates a `fan`.
- `superadmin` implicitly passes every `admin` role check.

## API & WebSocket Contract

### Implemented (Phase 1)

- **`GET /api/health`** → `200 { "status": "ok" }`
- **`POST /api/auth/signup`**
  - Request: `{ "email": "fan@example.com", "password": "Password123!", "name": "Aarav" }`
  - Response: `201 { "token": "<jwt>", "user": { "id", "email", "name", "role": "fan", "mutedUntil" } }`
  - Errors: `400` invalid input, `409` duplicate email, `429` rate limit
- **`POST /api/auth/login`**
  - Request: `{ "email": "fan@example.com", "password": "Password123!" }`
  - Response: `200 { "token": "<jwt>", "user": { ... } }`
  - Errors: `400` invalid input, `401` bad credentials, `403` banned user, `429` rate limit
- **Unknown `/api/*`** → `404 { "error": "Not found", "path": "..." }`

### Planned Contract (Phases 2–7)

- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`
- `WS /ws?matchId=<id>&since=<seq>` (`"type": "ball"`, increasing integer `seq`)
- `POST /api/matches/:id/predictions` (`{ innings, over, bucket: "0-5" | "6-10" | "11+" }`)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` (`{ text }`)
- `POST /api/matches/:id/ask` (`{ question }` → `{ "answer": "..." }`)
- `POST /api/matches/:id/simulate` (admin / superadmin only)
- `/api/admin/*` (role management, match lifecycle, moderation, metrics, audit log)

## Known Limits

- PostgreSQL integration tests are currently skipped in environments where `DATABASE_URL` is not configured.
- Rate limiting in Phase 1 uses an in-memory sliding window; Redis-backed shared limits are planned for Phase 8.
- Deployment URL and live load-test metrics will be added once hosting and database env vars are configured.
