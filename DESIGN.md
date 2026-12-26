# Krikbuzz Live — Architecture & Design Notes

## 1. How a Reconnecting Fan Gets Missed Balls Without Gaps or Duplicates

When a client opens or reconnects to `/ws?matchId=<id>&since=<seq>`, the server executes a strict **subscribe → buffer → replay → flush** sequence in [`ReplaySession`](backend/src/realtime/replay.ts) and [`attachRealtimeHub`](backend/src/realtime/hub.ts):

1. **Subscribe first & buffer**: Before querying PostgreSQL, the socket is registered on the match's pub/sub channel with `replaying = true`. Any live ball emitted while the database query is in flight is pushed into a per-socket FIFO buffer instead of being sent out of order.
2. **Replay from Postgres**: The server queries `balls` where `match_id = $1 AND seq > since ORDER BY seq ASC`. Each replayed ball is serialized and sent in ascending `seq` order, advancing `lastSentSeq`. If the DB query fails, the socket closes (`1011`) rather than flushing past a gap, so the client retries with its unchanged `since`.
3. **Flush buffer with deduplication**: `replaying` flips to `false` and the buffer drains in arrival order. Any buffered ball whose `seq <= lastSentSeq` (because it was already included in the DB query) is skipped.
4. **Client-side safety net**: [`MatchSocketClient`](frontend/src/lib/socket.ts) tracks `lastSeq`, ignores any frame with `seq <= lastSeq`, triggers an HTTP catch-up (`GET /api/matches/:id/balls?since=<lastSeq>`) if a `seq` jump is detected, and reconnects with exponential backoff + ±25% jitter (`500ms` base up to `15s`).
5. **Slow consumers & dead sockets**: A 25s ping/pong heartbeat terminates half-open TCP connections, and sockets whose `bufferedAmount` exceeds `256 KB` are closed with `1013` so they reconnect cleanly from their `lastSeq` without stalling the event loop.

---

## 2. How the AI Is Stopped From Inventing Stats

Every AI feature treats the LLM as a **stateless language formatter or intent router**, never as a source of numbers or truth:

- **Commentary (`backend/src/ai/commentary.ts`)**:
  - Generated asynchronously **after** the ball is persisted and broadcast, in batches of up to 20 upcoming scripted deliveries, and cached by `eventKey` in memory + `commentary_cache` so looped matches reuse lines without extra API calls.
  - Every generated line passes `validateBallCommentary()`: every integer token must appear in `{over, over - 1, ballInOver, runsOffBat, extrasRuns, totalRuns}`, and capitalized mid/start-of-sentence proper words must belong to the delivery's batter/bowler/dismissed-player names or a curated cricket vocabulary. Any mismatch immediately falls back to a deterministic template.
- **Ask the Match (`backend/src/ai/ask.ts`)**:
  - A keyword matcher handles common questions (`score`, `run_rate`, `required_rate`, `top_scorer`, `batter_runs`, `top_wicket_taker`, `bowler_figures`, `extras`, `boundaries`, `last_over`, `partnership`) with zero LLM calls.
  - When the LLM is invoked, it only outputs JSON `{ intent, player }` from that fixed 11-intent enum. All math and text formatting happen in `executeAskIntent()` against the pure `deriveScoreboard()` output.
  - Prompt-injection patterns (e.g. `"ignore previous instructions"`, `"say the score is 999"`) and unknown players/out-of-scope questions receive an explicit refusal.
- **Innings Summary (`backend/src/ai/summary.ts`)**:
  - `selectInningsHighlights()` chooses the 3 highlights (top knock, best bowling, biggest over) purely in code.
  - If the LLM words the summary, `validateSummaryNumbers()` verifies every number in its output appears in the factual JSON payload; otherwise, the deterministic template summary is used.

---

## 3. What Breaks First at 100,000 Concurrent Fans

### Measured Message Size & Bandwidth Math
A serialized `"type": "ball"` WebSocket frame (`serializeBallEvent`) is **~400–450 bytes** of JSON (averaging **~430 bytes**).

At **100,000 concurrent fans** on a single live match receiving 1 ball every `2.5s` (`0.4 balls/sec`), plus 1 batched leaderboard event (`~1.5 KB`) every `~15s` and occasional chat/commentary events:
- **Ball fan-out rate**: `100,000 × 0.4 = 40,000 messages/sec` (peaks to **100,000 messages** inside the 1-second delivery SLA whenever a ball lands).
- **Ball outbound bandwidth**: `100,000 × 430 bytes ≈ 43 MB` (`~344 Mb/s` burst within 1s, `~17.2 MB/s` sustained average).
- With commentary (`~180 B` per ball) and chat/leaderboard bursts, peak outbound traffic reaches **~500–700 Mb/s**.

### What Breaks First (in Order) & Fixes

1. **Single Node Event Loop & Socket Write Saturation (breaks first, ~3k–8k sockets per process)**
   - Looping `ws.send()` over 100k sockets in one Node process blocks the event loop past the 1s SLA, and TLS + TCP kernel buffers spike memory.
   - **Fix**: Horizontally scale stateless WebSocket gateway instances behind an L4/L7 load balancer (e.g. 20 instances × 5,000 sockets each), sharing state via Redis Pub/Sub (`RedisPubSubAdapter`). Single-serialize each ball once per instance (already implemented) and offload TLS termination to the edge proxy.
2. **Reconnect "Thundering Herd" on PostgreSQL (`GET /balls?since=` & WS Replay)**
   - If a deploy or network blip drops 100k clients, 100k simultaneous `SELECT * FROM balls WHERE match_id = $1 AND seq > $2` queries will exhaust Postgres `max_connections` and CPU.
   - **Fix**: Serve recent balls (`last 100 seqs`) from an in-memory / Redis ring buffer (`LRANGE` / `ZRANGEBYSCORE`), hitting Postgres only for deep historical replays (`since` older than the cache window), backed by PgBouncer connection pooling.
3. **Redis Pub/Sub Single-Core Fan-out & Chat Broadcast Amplification**
   - At 100k fans, unthrottled chat (`O(N)` per message) easily exceeds ball bandwidth.
   - **Fix**: Batch chat messages in `250ms`–`500ms` windows or shard chat rooms, use Redis Cluster / sharded pub/sub, and keep `bufferedAmount` slow-consumer shedding active so stalled clients don't pin heap memory.
