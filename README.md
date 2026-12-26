# Krikbuzz Live

**Built by [Suryansh Singh](https://suryanshsingh.vercel.app)**

Real-time, mobile-first cricket match centre with live ball-by-ball WebSocket updates, over predictions, moderated fan chat, and grounded AI commentary/Q&A (using fictional teams and players — **Coastal Strikers** vs **Highland Rovers**).

- **Architecture Deep Dive**: [ARCHITECTURE.md](ARCHITECTURE.md)
- **Design & 100k Scale Notes**: [DESIGN.md](DESIGN.md)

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

All 9 phases are implemented in code:
- **Phase 1**: Workspace scaffold, Postgres schema (`001_initial.sql`), single-`superadmin` partial unique index, seed script, auth/role middleware, `GET /api/health`, `/api/auth/signup`, `/api/auth/login`.
- **Phase 2**: Deterministic T20 match script, pure `deriveScoreboard()` reducer, row-locked `emitNextBall()` simulator, DB-backed scheduler, `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/balls?since=`, admin `POST /api/matches/:id/simulate`.
- **Phase 3**: WebSocket hub (`/ws?matchId=&since=`) with subscribe-buffer-replay-flush, ping/pong heartbeat, slow-consumer shedding, single-serialize broadcast, client reconnect with backoff + jitter, and `ws-load.ts` load test script.
- **Phase 4**: Predictions (`"0-5"`, `"6-10"`, `"11+"`), server-side first-delivery lock, unique constraint (`409`), idempotent scoring (`10`/`3`/`0`), live leaderboard + batched WS updates.
- **Phase 5**: Chat with sliding-window rate limit (`5/10s` → `429`), English/Hindi/Hinglish local abuse check + short-timeout LLM moderation (`422`), text-only rendering.
- **Phase 6**: Grounded AI via swappable `llm` interface (Gemini/Groq), batched commentary + cache + number/name validator + template fallback, Ask the match (keyword fast-path + 11 typed intents + refusal on injection/unknown players), innings summary with code-selected highlights.
- **Phase 7**: `/api/admin/*` and `/admin` Control Room (roles, matches, moderation, metrics, AI usage, audit log), `Landing`, `Match`, `Login`, `Signup`, `NotFound` pages, skeletons, waking-up banner, `ErrorBoundary`, light/dark themes.
- **Phase 8**: Redis pub/sub (`RedisPubSubAdapter`), distributed simulator & scheduler locks, Redis sliding-window rate limits, Redis leaderboard sorted set, scoreboard cache, two-instance test, and `DESIGN.md`.
- **Phase 9**: PWA manifest + service worker + offline `localStorage` scorecard fallback, opt-in wicket notifications, voice Ask with typed fallback.

## Deployment (Backend on Render + Frontend on Vercel)

### 1. Deploy Backend on Render
1. Create a **PostgreSQL** database on Render (or Neon/Supabase) and copy its connection string (`DATABASE_URL`). Optionally create a **Redis** instance (`REDIS_URL`) for multi-instance scaling.
2. Create a new **Web Service** on Render connected to this repo:
   - **Root Directory**: `backend`
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Set these **Environment Variables** in Render:
   - `NODE_ENV=production`
   - `TRUST_PROXY=true`
   - `DATABASE_URL=<your-postgres-url>`
   - `REDIS_URL=<optional-redis-url>`
   - `JWT_SECRET=<random-32+-char-secret>`
   - `JWT_EXPIRES_IN=24h`
   - `CORS_ORIGIN=https://<your-vercel-app>.vercel.app` (comma-separated if multiple origins; trailing slash is stripped automatically)
   - `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`, `SUPERADMIN_NAME`
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`
   - `DEMO_BALL_INTERVAL_MS=2500`
   - `LLM_PROVIDER=none` (or `gemini` / `groq` with `LLM_MODEL` and `GEMINI_API_KEY` / `GROQ_API_KEY`)
4. Migrations and seed (`superadmin`, `admin`, and the always-live `demo` match) run automatically on boot. The server binds to `0.0.0.0:$PORT`.

> **Tip**: Use a non-sleeping Render plan during evaluation so the WebSocket stays live continuously.

### 2. Deploy Frontend on Vercel
1. Import this repo in Vercel:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
2. Set these **Environment Variables** in Vercel:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
   - `VITE_WS_BASE_URL=wss://<your-render-service>.onrender.com` *(optional — automatically derived from `VITE_API_BASE_URL` if omitted)*
3. Deploy. `frontend/vercel.json` handles SPA rewrites so direct links like `/match/demo`, `/login`, `/signup`, and `/admin` work on refresh.
4. Copy your final Vercel URL back into Render's `CORS_ORIGIN` env var and trigger a redeploy (if you added a new custom domain).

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

### Backend (`backend/.env` / Render Environment Variables)

| Variable | Where to get it | Default / Example |
| --- | --- | --- |
| `PORT` | Auto-set by Render (keep `3000` locally) | `3000` |
| `NODE_ENV` | Set manually on Render | `production` |
| `TRUST_PROXY` | Set `true` on Render (for accurate IP rate limiting) | `true` |
| `CORS_ORIGIN` | Your deployed Vercel frontend URL (e.g. `https://krikbuzz-live.vercel.app`) | `http://localhost:5173` |
| `DATABASE_URL` | **Render Postgres** (Internal/External DB URL) or **[Neon](https://neon.tech)** (free tier) / **[Supabase](https://supabase.com)** | `postgres://user:pass@host:5432/db` |
| `REDIS_URL` | *(Optional, for Phase 8 multi-instance scaling)* **[Upstash Redis](https://upstash.com)** or **Render Key Value** | `rediss://default:pass@host:6379` |
| `JWT_SECRET` | Generate locally: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | *(min 16 chars)* |
| `JWT_EXPIRES_IN` | Set manually | `24h` |
| `SUPERADMIN_EMAIL` | Your chosen superadmin login email | `superadmin@krikbuzz.local` |
| `SUPERADMIN_PASSWORD` | Your chosen strong password (min 8 chars) | *(secret)* |
| `SUPERADMIN_NAME` | Display name for superadmin | `Chief Scorer` |
| `ADMIN_EMAIL` | Demo admin email (for reviewer `/simulate` tests) | `admin@krikbuzz.local` |
| `ADMIN_PASSWORD` | Demo admin password (min 8 chars) | *(secret)* |
| `ADMIN_NAME` | Display name for admin | `Match Admin` |
| `DEMO_BALL_INTERVAL_MS` | Cadence for `demo` match (must be ≤ 3000ms) | `2500` |
| `LLM_PROVIDER` | Choose `gemini`, `groq`, or `none` (uses safe local fallbacks) | `none` |
| `LLM_MODEL` | Gemini: `gemini-2.0-flash` · Groq: `openai/gpt-oss-20b` | *(optional)* |
| `LLM_TIMEOUT_MS` | Timeout before falling back to template/local check | `6000` |
| `GEMINI_API_KEY` | Free API key from **[Google AI Studio](https://aistudio.google.com/apikey)** | *(secret)* |
| `GROQ_API_KEY` | Free API key from **[Groq Console](https://console.groq.com/keys)** | *(secret)* |

### Frontend (`frontend/.env` / Vercel Environment Variables)

| Variable | Where to get it | Example |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Your deployed **Render Web Service URL** (leave empty in local dev) | `https://krikbuzz-live-api.onrender.com` |
| `VITE_WS_BASE_URL` | Same Render host with `wss://` *(optional — auto-derived from `VITE_API_BASE_URL`)* | `wss://krikbuzz-live-api.onrender.com` |

## Admin & Superadmin Setup

- `superadmin` and `admin` accounts are seeded on server boot (or via `cd backend && npm run seed`) from `SUPERADMIN_*` and `ADMIN_*` in `backend/.env`.
- PostgreSQL enforces **at most one `superadmin`** via a partial unique index: `UNIQUE (role) WHERE role = 'superadmin'`.
- Public signup (`POST /api/auth/signup`) strips any `role` field and always creates a `fan`.
- `superadmin` implicitly passes every `admin` role check.

## API & WebSocket Contract

### Implemented API & WebSocket Contract

- **`GET /api/health`** → `200 { "status": "ok" }`
- **`POST /api/auth/signup`** → `201 { "token", "user" }` (`400` invalid, `409` duplicate email, `429` rate limit; always creates `fan`)
- **`POST /api/auth/login`** → `200 { "token", "user" }` (`400` invalid, `401` bad credentials, `403` banned, `429` rate limit)
- **`GET /api/matches`** → `{ matches, live, upcoming, completed }`
- **`GET /api/matches/:id`** → `{ match, scoreboard }` (`404` unknown match)
- **`GET /api/matches/:id/balls?since=<seq>`** → `{ "balls": [...] }` ascending strictly after `since` (`400` / `404`)
- **`WS /ws?matchId=<id>&since=<seq>`** → `"type": "ball"` with increasing integer `seq`, plus `"commentary"`, `"leaderboard"`, `"chat"`, `"chat_deleted"`, `"summary"`
- **`POST /api/matches/:id/predictions`** → `{ innings, over, bucket: "0-5" | "6-10" | "11+" }` (`401` / `409` locked or duplicate)
- **`GET /api/matches/:id/predictions/me`** (`requireAuth`)
- **`GET /api/matches/:id/leaderboard`** (optionalAuth, includes caller's `me` rank)
- **`GET /api/matches/:id/chat`** / **`POST /api/matches/:id/chat`** (`{ text }`; `401` / `403` muted / `422` abusive / `429` > 5 in 10s)
- **`POST /api/matches/:id/ask`** → `{ "answer": "..." }` (`400` / `429`)
- **`POST /api/matches/:id/simulate`** (admin / superadmin only; `401` / `403`)
- **`/api/admin/*`** (`metrics`, `users`, `users/:id/role` [superadmin], `users/:id/moderate`, `matches`, `chat/:messageId`, `audit` [superadmin])
- **Unknown `/api/*`** → `404 { "error": "Not found", "path": "..." }`

## Known Limits

- PostgreSQL integration tests are currently skipped in environments where `DATABASE_URL` is not configured.
- Rate limiting in Phase 1 uses an in-memory sliding window; Redis-backed shared limits are planned for Phase 8.
- Deployment URL and live load-test metrics will be added once hosting and database env vars are configured.
