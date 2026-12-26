import http from 'node:http';
import { createApp } from './app.js';
import { config } from './config.js';
import { closeDb, hasDatabaseConfig, runMigrations } from './db/client.js';
import { runSeed } from './db/seed.js';
import { startScheduler, stopScheduler } from './engine/scheduler.js';
import { startSimulator, stopSimulator } from './engine/simulator.js';

async function bootstrap(): Promise<void> {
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

  server.listen(config.PORT, () => {
    console.log(`[server] Krikbuzz Live listening on http://localhost:${config.PORT}`);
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
    server.close(async () => {
      await closeDb();
      process.exit(0);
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
