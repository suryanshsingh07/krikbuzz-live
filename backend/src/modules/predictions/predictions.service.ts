import { query, withTransaction } from '../../db/client.js';
import type { BallRecord } from '../../engine/script.js';
import { AppError } from '../../middleware/error.js';
import { getRedisClient } from '../../realtime/redis.js';
import { PREDICTION_BUCKETS, type CreatePredictionInput, type PredictionBucket } from './predictions.schema.js';

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * 10 points for exact bucket, 3 for adjacent bucket, else 0.
 */
export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  points: number;
  actualBucket: PredictionBucket;
  exact: boolean;
  adjacent: boolean;
} {
  const actualBucket = bucketForRuns(actualRuns);
  const pIdx = PREDICTION_BUCKETS.indexOf(predicted);
  const aIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  const diff = Math.abs(pIdx - aIdx);

  if (diff === 0) return { points: 10, actualBucket, exact: true, adjacent: false };
  if (diff === 1) return { points: 3, actualBucket, exact: false, adjacent: true };
  return { points: 0, actualBucket, exact: false, adjacent: false };
}

export interface PredictionRecord {
  id: string;
  userId: string;
  matchId: string;
  cycle: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  points: number | null;
  actualRuns: number | null;
  scoredAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  predictionsCount: number;
}

export interface LeaderboardResponse {
  matchId: string;
  cycle: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
}

interface PredictionRow {
  id: string;
  user_id: string;
  match_id: string;
  cycle: number;
  innings: number;
  over_num: number;
  bucket: PredictionBucket;
  points: number | null;
  actual_runs: number | null;
  scored_at: Date | null;
  created_at: Date;
}

function mapPredictionRow(row: PredictionRow): PredictionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    matchId: row.match_id,
    cycle: row.cycle,
    innings: row.innings,
    over: row.over_num,
    bucket: row.bucket,
    points: row.points,
    actualRuns: row.actual_runs,
    scoredAt: row.scored_at ? row.scored_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export async function placePrediction(
  userId: string,
  matchId: string,
  input: CreatePredictionInput
): Promise<PredictionRecord> {
  return withTransaction(async (client) => {
    const matchRes = await client.query<{
      id: string;
      status: string;
      current_cycle: number;
      overs_limit: number;
    }>(
      `SELECT id, status, current_cycle, overs_limit
       FROM matches
       WHERE id = $1
       LIMIT 1`,
      [matchId]
    );

    const match = matchRes.rows[0];
    if (!match) {
      throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
    }
    if (match.status === 'completed' || match.status === 'cancelled') {
      throw new AppError(409, `Match '${matchId}' is ${match.status}`, { code: 'MATCH_NOT_ACTIVE' });
    }
    if (input.over > match.overs_limit) {
      throw new AppError(400, `Over must be between 1 and ${match.overs_limit}`, {
        code: 'INVALID_OVER',
      });
    }

    // Server-side lock: once ANY delivery of this over exists (legal or illegal), it is locked.
    const startedRes = await client.query<{ exists: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM balls
         WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4
       ) AS exists`,
      [matchId, match.current_cycle, input.innings, input.over]
    );

    if (startedRes.rows[0]?.exists) {
      throw new AppError(409, `Over ${input.over} locked`, { code: 'OVER_LOCKED' });
    }

    // Check duplicate before insert (and DB UNIQUE constraint also guarantees atomicity).
    try {
      const insertRes = await client.query<PredictionRow>(
        `INSERT INTO predictions (user_id, match_id, cycle, innings, over_num, bucket)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [userId, matchId, match.current_cycle, input.innings, input.over, input.bucket]
      );
      return mapPredictionRow(insertRes.rows[0]!);
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === '23505') {
        throw new AppError(409, `Prediction already submitted for innings ${input.innings} over ${input.over}`, {
          code: 'DUPLICATE_PREDICTION',
        });
      }
      throw err;
    }
  });
}

/**
 * Idempotently score all unscored predictions for a finished (or innings-truncated) over.
 * Only rows with `scored_at IS NULL` are updated, so re-running never double-counts points.
 */
export async function scoreCompletedOver(
  matchId: string,
  cycle: number,
  innings: 1 | 2,
  over: number
): Promise<number> {
  return withTransaction(async (client) => {
    const runsRes = await client.query<{ total_runs: number }>(
      `SELECT COALESCE(SUM(runs_off_bat + extras_runs), 0)::int AS total_runs
       FROM balls
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4`,
      [matchId, cycle, innings, over]
    );
    const actualRuns = runsRes.rows[0]?.total_runs ?? 0;

    // Lock only unscored predictions for this over.
    const pendingRes = await client.query<{
      id: string;
      user_id: string;
      bucket: PredictionBucket;
    }>(
      `SELECT id, user_id, bucket
       FROM predictions
       WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4
         AND scored_at IS NULL
       FOR UPDATE`,
      [matchId, cycle, innings, over]
    );

    if (pendingRes.rows.length === 0) return 0;

    const scoredUsers: Array<{ userId: string; points: number }> = [];

    for (const row of pendingRes.rows) {
      const outcome = scorePrediction(row.bucket, actualRuns);

      await client.query(
        `UPDATE predictions
         SET points = $2, actual_runs = $3, scored_at = now()
         WHERE id = $1 AND scored_at IS NULL`,
        [row.id, outcome.points, actualRuns]
      );

      await client.query(
        `INSERT INTO leaderboard_scores (match_id, cycle, user_id, points, exact_hits, adjacent_hits, predictions_count, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 1, now())
         ON CONFLICT (match_id, cycle, user_id)
         DO UPDATE SET
           points = leaderboard_scores.points + EXCLUDED.points,
           exact_hits = leaderboard_scores.exact_hits + EXCLUDED.exact_hits,
           adjacent_hits = leaderboard_scores.adjacent_hits + EXCLUDED.adjacent_hits,
           predictions_count = leaderboard_scores.predictions_count + 1,
           updated_at = now()`,
        [matchId, cycle, row.user_id, outcome.points, outcome.exact ? 1 : 0, outcome.adjacent ? 1 : 0]
      );
      scoredUsers.push({ userId: row.user_id, points: outcome.points });
    }

    // Mirror increments into Redis sorted set for cross-instance leaderboard reads.
    const redis = getRedisClient();
    if (redis && scoredUsers.length > 0) {
      const zKey = `krikbuzz:lb:${matchId}:${cycle}`;
      const pipe = redis.pipeline();
      for (const u of scoredUsers) {
        pipe.zincrby(zKey, u.points, u.userId);
      }
      pipe.pexpire(zKey, 24 * 60 * 60 * 1000);
      await pipe.exec().catch(() => undefined);
    }

    return pendingRes.rows.length;
  });
}

export async function getLeaderboard(matchId: string, currentUserId?: string): Promise<LeaderboardResponse> {
  const matchRes = await query<{ id: string; current_cycle: number }>(
    `SELECT id, current_cycle FROM matches WHERE id = $1 LIMIT 1`,
    [matchId]
  );
  const match = matchRes.rows[0];
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }

  const rowsRes = await query<{
    user_id: string;
    name: string;
    points: number;
    exact_hits: number;
    adjacent_hits: number;
    predictions_count: number;
  }>(
    `SELECT ls.user_id, u.name, ls.points, ls.exact_hits, ls.adjacent_hits, ls.predictions_count
     FROM leaderboard_scores ls
     JOIN users u ON u.id = ls.user_id
     WHERE ls.match_id = $1 AND ls.cycle = $2
     ORDER BY ls.points DESC, ls.exact_hits DESC, u.name ASC`,
    [matchId, match.current_cycle]
  );

  const entries: LeaderboardEntry[] = rowsRes.rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.user_id,
    name: r.name,
    points: r.points,
    exactHits: r.exact_hits,
    adjacentHits: r.adjacent_hits,
    predictionsCount: r.predictions_count,
  }));

  const me = currentUserId ? entries.find((e) => e.userId === currentUserId) ?? null : null;

  return {
    matchId,
    cycle: match.current_cycle,
    entries,
    me,
  };
}

export async function getUserPredictions(userId: string, matchId: string): Promise<PredictionRecord[]> {
  const matchRes = await query<{ current_cycle: number }>(
    `SELECT current_cycle FROM matches WHERE id = $1 LIMIT 1`,
    [matchId]
  );
  const match = matchRes.rows[0];
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }

  const res = await query<PredictionRow>(
    `SELECT * FROM predictions
     WHERE user_id = $1 AND match_id = $2 AND cycle = $3
     ORDER BY innings ASC, over_num ASC`,
    [userId, matchId, match.current_cycle]
  );
  return res.rows.map(mapPredictionRow);
}

/**
 * Determine whether a newly emitted ball completed an over or ended an innings,
 * and score the relevant over idempotently.
 */
export async function maybeScoreAfterBall(ball: BallRecord, inningsEnded: boolean): Promise<boolean> {
  // Check legal balls bowled in this over so far.
  const countRes = await query<{ legal_balls: number }>(
    `SELECT COUNT(*)::int AS legal_balls
     FROM balls
     WHERE match_id = $1 AND cycle = $2 AND innings = $3 AND over_num = $4 AND legal = true`,
    [ball.matchId, ball.cycle, ball.innings, ball.over]
  );
  const legalInOver = countRes.rows[0]?.legal_balls ?? 0;

  if (legalInOver >= 6 || inningsEnded) {
    const scored = await scoreCompletedOver(ball.matchId, ball.cycle, ball.innings, ball.over);
    return scored > 0;
  }
  return false;
}

/** Batches leaderboard WS broadcasts to at most once per second per match. */
const pendingBroadcasts = new Map<string, NodeJS.Timeout>();

export function scheduleLeaderboardBroadcast(
  matchId: string,
  publishFn: (matchId: string, data: LeaderboardResponse) => Promise<void>
): void {
  if (pendingBroadcasts.has(matchId)) return;
  const timer = setTimeout(() => {
    pendingBroadcasts.delete(matchId);
    void getLeaderboard(matchId)
      .then((board) => publishFn(matchId, board))
      .catch((err) => console.error('[leaderboard] broadcast failed:', err));
  }, 1000);
  timer.unref?.();
  pendingBroadcasts.set(matchId, timer);
}
