import { config } from '../config.js';
import { query, withTransaction } from '../db/client.js';
import { AppError } from '../middleware/error.js';
import { getMatchScript, type BallRecord, type ExtrasType, type ScriptedDelivery } from './script.js';
import { deriveScoreboard, type Scoreboard } from './scoreboard.js';

export type BallListener = (
  ball: BallRecord,
  scoreboard: Scoreboard,
  meta: {
    cycleStarted: boolean;
    inningsEnded: boolean;
    matchEnded: boolean;
    upcomingWindow: ScriptedDelivery[];
  }
) => void | Promise<void>;

interface MatchRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: 'scheduled' | 'live' | 'innings_break' | 'completed' | 'cancelled';
  overs_limit: number;
  current_cycle: number;
  is_demo: boolean;
  seed: number;
  script_index: number;
}

interface BallRow {
  match_id: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  over_num: number;
  ball_in_over: number;
  striker: string;
  non_striker: string;
  bowler: string;
  runs_off_bat: number;
  extras_type: ExtrasType;
  extras_runs: number;
  wicket_type: string | null;
  dismissed_player: string | null;
  legal: boolean;
  commentary: string | null;
  event_key: string;
  ts: Date;
}

export function mapBallRow(row: BallRow): BallRecord {
  return {
    matchId: row.match_id,
    cycle: row.cycle,
    seq: row.seq,
    innings: row.innings,
    over: row.over_num,
    ballInOver: row.ball_in_over,
    striker: row.striker,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runsOffBat: row.runs_off_bat,
    extrasType: row.extras_type,
    extrasRuns: row.extras_runs,
    wicketType: row.wicket_type,
    dismissedPlayer: row.dismissed_player,
    legal: row.legal,
    commentary: row.commentary,
    eventKey: row.event_key,
    ts: row.ts.toISOString(),
  };
}

export interface EmitResult {
  ball: BallRecord;
  scoreboard: Scoreboard;
  cycleStarted: boolean;
  inningsEnded: boolean;
  matchEnded: boolean;
  upcomingWindow: ScriptedDelivery[];
}

const listeners = new Set<BallListener>();
let demoTimer: NodeJS.Timeout | null = null;
let ticking = false;
let lockFn: (key: string, ttlMs: number) => Promise<boolean> = async () => true;

export function onBallEmitted(listener: BallListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Plug in a Redis distributed lock in Phase 8 so only one instance runs the simulator. */
export function setSimulatorLockFn(fn: (key: string, ttlMs: number) => Promise<boolean>): void {
  lockFn = fn;
}

/**
 * Single emit code path used by BOTH the live simulator loop and admin `POST /simulate`.
 * Always persists to Postgres first inside a row-locked transaction, then notifies listeners.
 */
export async function emitNextBall(matchId: string): Promise<EmitResult> {
  const result = await withTransaction(async (client) => {
    const matchRes = await client.query<MatchRow>(
      `SELECT id, title, team_a, team_b, status, overs_limit, current_cycle, is_demo, seed, script_index
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId]
    );

    const match = matchRes.rows[0];
    if (!match) {
      throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
    }
    if (match.status === 'cancelled' || (match.status === 'completed' && !match.is_demo)) {
      throw new AppError(409, `Match '${matchId}' is ${match.status}`, { code: 'MATCH_NOT_ACTIVE' });
    }

    const script = getMatchScript(match.seed, match.overs_limit);
    if (script.length === 0) {
      throw new AppError(500, 'Match script is empty');
    }

    let cycle = match.current_cycle;
    let scriptIndex = match.script_index;
    let cycleStarted = false;

    if (scriptIndex >= script.length) {
      if (!match.is_demo) {
        await client.query(`UPDATE matches SET status = 'completed', updated_at = now() WHERE id = $1`, [
          match.id,
        ]);
        throw new AppError(409, `Match '${matchId}' is completed`, { code: 'MATCH_COMPLETED' });
      }
      cycle += 1;
      scriptIndex = 0;
      cycleStarted = true;
    }

    const delivery = script[scriptIndex]!;

    // Compute monotonically increasing seq strictly from DB so restarts never reuse a seq.
    const seqRes = await client.query<{ max_seq: number }>(
      `SELECT COALESCE(MAX(seq), 0)::int AS max_seq FROM balls WHERE match_id = $1`,
      [match.id]
    );
    const nextSeq = (seqRes.rows[0]?.max_seq ?? 0) + 1;

    const insertRes = await client.query<BallRow>(
      `INSERT INTO balls (
         match_id, cycle, seq, innings, over_num, ball_in_over,
         striker, non_striker, bowler, runs_off_bat,
         extras_type, extras_runs, wicket_type, dismissed_player,
         legal, event_key
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING *`,
      [
        match.id,
        cycle,
        nextSeq,
        delivery.innings,
        delivery.over,
        delivery.ballInOver,
        delivery.striker,
        delivery.nonStriker,
        delivery.bowler,
        delivery.runsOffBat,
        delivery.extrasType,
        delivery.extrasRuns,
        delivery.wicketType,
        delivery.dismissedPlayer,
        delivery.legal,
        delivery.eventKey,
      ]
    );

    const ball = mapBallRow(insertRes.rows[0]!);
    const nextDelivery = script[scriptIndex + 1] ?? null;
    const inningsEnded = Boolean(delivery.innings === 1 && (!nextDelivery || nextDelivery.innings === 2));
    const matchEnded = !nextDelivery;

    let nextStatus: MatchRow['status'] = 'live';
    if (!match.is_demo) {
      if (matchEnded) nextStatus = 'completed';
      else if (inningsEnded) nextStatus = 'innings_break';
    }

    await client.query(
      `UPDATE matches
       SET current_cycle = $2,
           script_index = $3,
           status = $4,
           updated_at = now()
       WHERE id = $1`,
      [match.id, cycle, scriptIndex + 1, nextStatus]
    );

    // Load current cycle balls to derive exact scoreboard (pure reducer).
    const cycleBallsRes = await client.query<BallRow>(
      `SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC`,
      [match.id, cycle]
    );
    const scoreboard = deriveScoreboard(cycleBallsRes.rows.map(mapBallRow), {
      matchId: match.id,
      title: match.title,
      teamA: match.team_a,
      teamB: match.team_b,
      status: nextStatus,
      cycle,
      oversLimit: match.overs_limit,
    });

    const upcomingWindow = script.slice(scriptIndex + 1, scriptIndex + 21);
    return { ball, scoreboard, cycleStarted, inningsEnded, matchEnded, upcomingWindow };
  });

  // Broadcast / notify ONLY after the DB transaction has committed.
  for (const listener of listeners) {
    try {
      await listener(result.ball, result.scoreboard, {
        cycleStarted: result.cycleStarted,
        inningsEnded: result.inningsEnded,
        matchEnded: result.matchEnded,
        upcomingWindow: result.upcomingWindow,
      });
    } catch (err) {
      console.error('[simulator] listener error:', err);
    }
  }

  return result;
}

async function tickLiveMatches(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const acquired = await lockFn('krikbuzz:lock:simulator', Math.max(2000, config.DEMO_BALL_INTERVAL_MS * 2));
    if (!acquired) return;

    const liveRes = await query<{ id: string }>(
      `SELECT id FROM matches WHERE status = 'live' OR is_demo = true ORDER BY id ASC`
    );

    for (const row of liveRes.rows) {
      try {
        await emitNextBall(row.id);
      } catch (err) {
        if (!(err instanceof AppError && err.statusCode === 409)) {
          console.error(`[simulator] failed emitting ball for ${row.id}:`, err);
        }
      }
    }
  } catch (err) {
    console.error('[simulator] tick error:', err);
  } finally {
    ticking = false;
  }
}

export function startSimulator(): void {
  if (demoTimer) return;
  const intervalMs = config.DEMO_BALL_INTERVAL_MS;
  demoTimer = setInterval(() => {
    void tickLiveMatches();
  }, intervalMs);
  console.log(`[simulator] started (${intervalMs}ms cadence)`);
}

export function stopSimulator(): void {
  if (demoTimer) {
    clearInterval(demoTimer);
    demoTimer = null;
    console.log('[simulator] stopped');
  }
}
