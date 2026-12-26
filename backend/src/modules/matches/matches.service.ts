import { query } from '../../db/client.js';
import type { BallRecord, ExtrasType } from '../../engine/script.js';
import { deriveScoreboard, type Scoreboard } from '../../engine/scoreboard.js';
import { emitNextBall, mapBallRow } from '../../engine/simulator.js';
import { AppError } from '../../middleware/error.js';

// Short-TTL scoreboard cache per match+cycle; invalidated immediately when a ball is emitted.
const scoreboardCache = new Map<string, { expiresAt: number; data: { match: PublicMatch; scoreboard: Scoreboard } }>();

export function invalidateMatchCache(matchId: string): void {
  scoreboardCache.delete(matchId);
}

interface MatchDbRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: 'scheduled' | 'live' | 'innings_break' | 'completed' | 'cancelled';
  starts_at: Date;
  overs_limit: number;
  current_cycle: number;
  is_demo: boolean;
}

export interface PublicMatch {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchDbRow['status'];
  startsAt: string;
  oversLimit: number;
  currentCycle: number;
  isDemo: boolean;
}

interface BallDbRow {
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

function toPublicMatch(row: MatchDbRow): PublicMatch {
  return {
    id: row.id,
    title: row.title,
    teamA: row.team_a,
    teamB: row.team_b,
    status: row.status,
    startsAt: row.starts_at.toISOString(),
    oversLimit: row.overs_limit,
    currentCycle: row.current_cycle,
    isDemo: row.is_demo,
  };
}

export async function listMatches(): Promise<{
  matches: PublicMatch[];
  live: PublicMatch[];
  upcoming: PublicMatch[];
  completed: PublicMatch[];
}> {
  const res = await query<MatchDbRow>(
    `SELECT id, title, team_a, team_b, status, starts_at, overs_limit, current_cycle, is_demo
     FROM matches
     ORDER BY is_demo DESC, starts_at ASC`
  );

  const matches = res.rows.map(toPublicMatch);
  return {
    matches,
    live: matches.filter((m) => m.status === 'live' || m.status === 'innings_break'),
    upcoming: matches.filter((m) => m.status === 'scheduled'),
    completed: matches.filter((m) => m.status === 'completed' || m.status === 'cancelled'),
  };
}

export async function getMatchWithScoreboard(matchId: string): Promise<{
  match: PublicMatch;
  scoreboard: Scoreboard;
}> {
  const cached = scoreboardCache.get(matchId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const matchRes = await query<MatchDbRow>(
    `SELECT id, title, team_a, team_b, status, starts_at, overs_limit, current_cycle, is_demo
     FROM matches
     WHERE id = $1
     LIMIT 1`,
    [matchId]
  );

  const row = matchRes.rows[0];
  if (!row) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }

  const ballsRes = await query<BallDbRow>(
    `SELECT * FROM balls WHERE match_id = $1 AND cycle = $2 ORDER BY seq ASC`,
    [row.id, row.current_cycle]
  );

  const match = toPublicMatch(row);
  const scoreboard = deriveScoreboard(ballsRes.rows.map(mapBallRow), {
    matchId: match.id,
    title: match.title,
    teamA: match.teamA,
    teamB: match.teamB,
    status: match.status,
    cycle: match.currentCycle,
    oversLimit: match.oversLimit,
  });

  const payload = { match, scoreboard };
  scoreboardCache.set(matchId, { expiresAt: Date.now() + 1500, data: payload });
  return payload;
}

export async function getBallsSince(matchId: string, since: number): Promise<BallRecord[]> {
  const exists = await query<{ id: string }>('SELECT id FROM matches WHERE id = $1 LIMIT 1', [
    matchId,
  ]);
  if (exists.rows.length === 0) {
    throw new AppError(404, `Match '${matchId}' not found`, { code: 'MATCH_NOT_FOUND' });
  }

  const res = await query<BallDbRow>(
    `SELECT * FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC`,
    [matchId, since]
  );

  return res.rows.map(mapBallRow);
}

export async function simulateNextBall(matchId: string) {
  return emitNextBall(matchId);
}
