import { query } from '../db/client.js';

export type MatchStartListener = (matchId: string) => void | Promise<void>;

let timer: NodeJS.Timeout | null = null;
let running = false;
let lockFn: (key: string, ttlMs: number) => Promise<boolean> = async () => true;
let onStart: MatchStartListener | null = null;

/** Plug in a Redis distributed lock in Phase 8 so only one instance transitions each match. */
export function setSchedulerLockFn(fn: (key: string, ttlMs: number) => Promise<boolean>): void {
  lockFn = fn;
}

export function onMatchStarted(listener: MatchStartListener): void {
  onStart = listener;
}

/**
 * Checks Postgres every 1s so due scheduled matches transition to `live` within 2s of `starts_at`,
 * even across server restarts.
 */
export async function runSchedulerTick(): Promise<string[]> {
  if (running) return [];
  running = true;
  const started: string[] = [];

  try {
    const due = await query<{ id: string }>(
      `SELECT id
       FROM matches
       WHERE status = 'scheduled' AND starts_at <= now()
       ORDER BY starts_at ASC`
    );

    for (const row of due.rows) {
      const acquired = await lockFn(`krikbuzz:lock:start:${row.id}`, 10_000);
      if (!acquired) continue;

      const updated = await query<{ id: string }>(
        `UPDATE matches
         SET status = 'live', updated_at = now()
         WHERE id = $1 AND status = 'scheduled'
         RETURNING id`,
        [row.id]
      );

      if (updated.rows[0]) {
        started.push(row.id);
        console.log(`[scheduler] started match: ${row.id}`);
        if (onStart) {
          await onStart(row.id);
        }
      }
    }
  } catch (err) {
    console.error('[scheduler] tick error:', err);
  } finally {
    running = false;
  }

  return started;
}

export function startScheduler(): void {
  if (timer) return;
  timer = setInterval(() => {
    void runSchedulerTick();
  }, 1000);
  console.log('[scheduler] started (1000ms poll)');
}

export function stopScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
    console.log('[scheduler] stopped');
  }
}
