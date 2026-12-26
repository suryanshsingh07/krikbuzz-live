import http from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { closeDb, hasDatabaseConfig, runMigrations } from './db/client.js';
import { runSeed } from './db/seed.js';
import { setSchedulerLockFn, startScheduler, stopScheduler } from './engine/scheduler.js';
import { onBallEmitted, setSimulatorLockFn, startSimulator, stopSimulator } from './engine/simulator.js';
import { attachCommentaryForBall } from './ai/commentary.js';
import { generateInningsSummary } from './ai/summary.js';
import { query } from './db/client.js';
import { mapBallRow } from './engine/simulator.js';
import { invalidateMatchCache } from './modules/matches/matches.service.js';
import {
  maybeScoreAfterBall,
  scheduleLeaderboardBroadcast,
} from './modules/predictions/predictions.service.js';
import { attachRealtimeHub } from './realtime/hub.js';
import { getPubSub, setPubSubAdapter } from './realtime/pubsub.js';
import { acquireRedisLock, closeRedisClient, hasRedisConfig, RedisPubSubAdapter } from './realtime/redis.js';

async function bootstrap(): Promise<void> {
  if (hasRedisConfig()) {
    setPubSubAdapter(new RedisPubSubAdapter(config.REDIS_URL));
    setSimulatorLockFn(acquireRedisLock);
    setSchedulerLockFn(acquireRedisLock);
    console.log('[redis] enabled pub/sub and distributed locks');
  }
  let dbReady = false;
  if (hasDatabaseConfig()) {
    try {
      const applied = await runMigrations();
      if (applied.length > 0) {
        console.log(`[migrate] applied: ${applied.join(', ')}`);
      }
      await runSeed();
      dbReady = true;
    } catch (err) {
      console.error('[boot] database unavailable; API will return 503 for DB routes until Postgres is reachable:', (err as Error).message);
    }
  } else {
    console.warn('[boot] DATABASE_URL not set; starting API without database connection');
  }

  const app = createApp();
  const server = http.createServer(app);
  const hub = attachRealtimeHub(server);

  // Wire simulator output into the pub/sub hub AFTER DB commit.
  const unsubscribeBall = onBallEmitted(async (ball, scoreboard, meta) => {
    invalidateMatchCache(ball.matchId);
    await hub.publishBall(ball.matchId, ball);

    // Attach commentary asynchronously AFTER the ball broadcast (never blocks fan-out).
    void attachCommentaryForBall(ball, meta.upcomingWindow)
      .then((comm) =>
        hub.publishMatchEvent(ball.matchId, {
          type: 'commentary',
          seq: ball.seq,
          text: comm.text,
          provider: comm.provider,
        })
      )
      .catch((err) => console.error('[commentary] failed:', err));

    // Score completed/truncated overs asynchronously outside the ball broadcast path.
    void maybeScoreAfterBall(ball, meta.inningsEnded)
      .then((scored) => {
        if (scored) {
          scheduleLeaderboardBroadcast(ball.matchId, async (matchId, board) => {
            await hub.publishMatchEvent(matchId, { type: 'leaderboard', ...board });
          });
        }
      })
      .catch((err) => console.error('[predictions] scoring failed:', err));

    // Generate factual innings summary at innings end (or match end).
    if (meta.inningsEnded || meta.matchEnded) {
      const targetInnings: 1 | 2 = meta.inningsEnded ? 1 : 2;
      void query(
        `SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 AND innings = $3 ORDER BY seq ASC`,
        [ball.matchId, ball.cycle, targetInnings]
      )
        .then((res) =>
          generateInningsSummary(
            ball.matchId,
            ball.cycle,
            targetInnings,
            scoreboard,
            res.rows.map((r) => mapBallRow(r as Parameters<typeof mapBallRow>[0]))
          )
        )
        .then((summary) => {
          if (summary) {
            return hub.publishMatchEvent(ball.matchId, { type: 'summary', summary });
          }
          return undefined;
        })
        .catch((err) => console.error('[summary] failed:', err));
    }
  });

  server.listen(config.PORT, '0.0.0.0', () => {
    console.log(`[server] Krikbuzz Live listening on http://0.0.0.0:${config.PORT} (WS at /ws)`);
    if (dbReady) {
      startScheduler();
      startSimulator();
    }
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] received ${signal}, shutting down gracefully...`);
    stopScheduler();
    stopSimulator();
    unsubscribeBall();
    void hub.close().then(() => {
      server.close(async () => {
        await getPubSub().close();
        await closeRedisClient();
        await closeDb();
        process.exit(0);
      });
    });
    // Hard timeout if keep-alive connections linger
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch(async (err) => {
  console.error('[boot] fatal error:', err);
  await closeDb();
  process.exit(1);
});
