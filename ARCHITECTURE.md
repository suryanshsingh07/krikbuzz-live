# Krikbuzz Live — Architecture

**Author:** Suryansh Singh — [suryanshsingh.vercel.app](https://suryanshsingh.vercel.app)

## System Overview

```mermaid
flowchart LR
  subgraph Client["Frontend (Vercel — React + Vite + PWA)"]
    UI["Scoreboard / Feed / Predict / Chat / Ask / Admin"]
    WSClient["MatchSocketClient (lastSeq, backoff+jitter)"]
    SW["Service Worker (offline shell + score cache)"]
  end

  subgraph Backend["Backend (Render — Node + Express + ws)"]
    API["REST API (/api/*)"]
    Hub["WebSocket Hub (/ws?matchId=&since=)"]
    Engine["Simulator & Scheduler (row-locked tx)"]
    AI["AI Layer (commentary, ask, moderation, summary)"]
  end

  PG[("PostgreSQL (Persistent State)")]
  Redis[("Redis (Optional — Pub/Sub, Locks, Rate Limits, ZSET)")]
  LLM["Gemini / Groq API"]

  UI -->|"HTTPS + Bearer JWT"| API
  WSClient <-->|"WSS /ws"| Hub
  API --> PG
  Engine -->|"Persist first"| PG
  Engine -->|"Publish after commit"| Hub
  Hub <-->|"Cross-instance fan-out"| Redis
  Engine -.->|"Distributed locks"| Redis
  AI -->|"Batched / short-timeout"| LLM
```

## Key Components & Data Flow

1. **Match Engine (`backend/src/engine/`)**
   - `script.ts`: Deterministic Mulberry32 PRNG generating a reproducible T20 match for invented teams (*Coastal Strikers* vs *Highland Rovers*).
   - `scoreboard.ts`: Single pure reducer (`deriveScoreboard()`) computing runs, wickets, legal-ball overs, CRR, RRR, target, extras, batters/bowlers, partnership, and over-strip chips.
   - `simulator.ts`: Single `emitNextBall()` path shared by the 2.5s live loop and admin `POST /api/matches/:id/simulate`. Uses a Postgres row lock (`FOR UPDATE`), monotonically increasing `seq` (`UNIQUE(match_id, seq)`), and cycle rollover for `demo`.
   - `scheduler.ts`: Polls Postgres every 1s to auto-start scheduled matches within 2s of `starts_at`, protected by a distributed lock.

2. **Realtime Hub & Replay (`backend/src/realtime/`)**
   - On connect to `/ws?matchId=<id>&since=<seq>`, `ReplaySession`:
     1. **Subscribes** to the match channel and sets `replaying = true` so incoming live balls are **buffered**.
     2. **Queries** Postgres for all balls with `seq > since` ascending and sends them in order, updating `lastSentSeq`.
     3. **Flushes** the buffer, skipping any `seq <= lastSentSeq`.
   - Single-serialize fan-out: each ball is `JSON.stringify`-serialized once and pushed identically to all sockets.
   - 25s ping/pong heartbeat prunes dead connections; `bufferedAmount > 256 KB` disconnects slow consumers (`1013`) so they resume cleanly with `since`.
   - In multi-instance mode (`REDIS_URL` set), `RedisPubSubAdapter` fans out across all backend instances and `acquireRedisLock` ensures only one instance drives the simulator.

3. **Predictions & Leaderboard (`backend/src/modules/predictions/`)**
   - Server locks predictions the moment the first delivery (legal or illegal) of an over is persisted.
   - DB unique constraint `(user_id, match_id, cycle, innings, over_num)` returns `409` on duplicates.
   - Scoring (`10` exact / `3` adjacent / `0` miss) runs inside a transaction against `scored_at IS NULL`, making it strictly idempotent.
   - Leaderboard updates batch to at most 1/sec over WS and mirror into a Redis sorted set (`krikbuzz:lb:<matchId>:<cycle>`).

4. **Grounded AI Layer (`backend/src/ai/`)**
   - Provider-agnostic `llm.ts` switches between `gemini`, `groq`, or `none` via env vars, with `AbortController` timeouts and `ai_usage` logging.
   - **Commentary**: Runs *after* the ball broadcast in background batches of ~20 upcoming scripted balls, cached by `eventKey`, validated against allowed numbers/names, falling back to deterministic templates.
   - **Ask the Match**: Keyword fast-path + LLM intent router mapping questions only to 11 fixed typed queries. No LLM math; answers come purely from `deriveScoreboard()`. Unknown players and prompt injections are refused.
   - **Moderation**: Fast local English/Hindi/Hinglish check (always runs) + short-timeout LLM classifier treating user text strictly as `<user_message>` data. Blocked chat returns `422`.
   - **Innings Summary**: 3 highlights chosen purely in code; LLM wording is number-checked before saving/broadcasting.

5. **Scaling at 100,000 Concurrent Fans**
   - Measured `"type": "ball"` frame size: **~430 bytes** JSON.
   - At 1 ball / 2.5s (`0.4/s`), 100k fans require **40,000 msg/s sustained** (**100,000 messages / ~43 MB burst** within 1s).
   - **What breaks first**: single Node process event loop / socket write loop (~3k–8k sockets).
   - **Ordered fixes**: (1) horizontally scale stateless WS gateways behind a load balancer using Redis pub/sub; (2) serve recent replays (`last 100 seq`) from a Redis ring buffer + PgBouncer to prevent reconnect thundering herds on Postgres; (3) batch chat fan-out (`250–500ms`) and use Redis Cluster / sharded pub/sub.

For deeper design rationale, see [DESIGN.md](DESIGN.md).
