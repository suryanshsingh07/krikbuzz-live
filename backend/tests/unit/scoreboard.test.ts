import { describe, expect, it } from 'vitest';
import { getMatchScript, type BallRecord } from '../../src/engine/script.js';
import { calcRunRate, deriveScoreboard, formatOvers, type MatchMeta } from '../../src/engine/scoreboard.js';

const baseMeta: MatchMeta = {
  matchId: 'demo',
  title: 'Coastal Strikers vs Highland Rovers',
  teamA: 'Coastal Strikers',
  teamB: 'Highland Rovers',
  status: 'live',
  cycle: 1,
  oversLimit: 20,
};

function makeBall(overrides: Partial<BallRecord> & { seq: number }): BallRecord {
  return {
    matchId: 'demo',
    cycle: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    striker: 'Rohan Kulkarni',
    nonStriker: 'Devansh Nair',
    bowler: 'Deepak Negi',
    runsOffBat: 0,
    extrasType: null,
    extrasRuns: 0,
    wicketType: null,
    dismissedPlayer: null,
    legal: true,
    eventKey: `k-${overrides.seq}`,
    ts: '2026-12-26T00:00:00.000Z',
    ...overrides,
  };
}

describe('Scoreboard pure reducer and deterministic script', () => {
  it('formats overs and run rate accurately', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(19)).toBe('3.1');
    expect(calcRunRate(0, 0)).toBe(0);
    expect(calcRunRate(12, 6)).toBe(12);
    expect(calcRunRate(15, 10)).toBe(9);
  });

  it('handles wides and no-balls without advancing legal ball count', () => {
    const balls: BallRecord[] = [
      makeBall({ seq: 1, ballInOver: 1, extrasType: 'wide', extrasRuns: 1, legal: false }),
      makeBall({ seq: 2, ballInOver: 2, runsOffBat: 4, extrasType: 'noball', extrasRuns: 1, legal: false }),
      makeBall({ seq: 3, ballInOver: 3, runsOffBat: 1, legal: true }),
    ];

    const sb = deriveScoreboard(balls, baseMeta);
    expect(sb.runs).toBe(7); // 1 wide + (4 bat + 1 nb) + 1 bat
    expect(sb.legalBalls).toBe(1);
    expect(sb.overs).toBe('0.1');
    expect(sb.extras.total).toBe(2);
    expect(sb.extras.wide).toBe(1);
    expect(sb.extras.noball).toBe(1);
    expect(sb.currentOverBalls).toHaveLength(3);
    expect(sb.currentOverBalls[0]!.label).toBe('Wd');
    expect(sb.currentOverBalls[1]!.label).toBe('Nb+4');
    // Wides don't count as balls faced; noball and legal ball do.
    const rohan = sb.innings1.batters.find((b) => b.name === 'Rohan Kulkarni')!;
    expect(rohan.runs).toBe(5);
    expect(rohan.balls).toBe(2);
    expect(rohan.fours).toBe(1);
  });

  it('rotates strike on odd runs and again at the end of an over', () => {
    const balls: BallRecord[] = [
      makeBall({ seq: 1, ballInOver: 1, runsOffBat: 1, striker: 'A', nonStriker: 'B' }),
      // After ball 1 (odd), strike rotates to B.
      makeBall({ seq: 2, ballInOver: 2, runsOffBat: 0, striker: 'B', nonStriker: 'A' }),
      makeBall({ seq: 3, ballInOver: 3, runsOffBat: 2, striker: 'B', nonStriker: 'A' }),
      makeBall({ seq: 4, ballInOver: 4, runsOffBat: 0, striker: 'B', nonStriker: 'A' }),
      makeBall({ seq: 5, ballInOver: 5, runsOffBat: 0, striker: 'B', nonStriker: 'A' }),
      // Odd run on ball 6 rotates B->A, then end-of-over rotates A->B.
      makeBall({ seq: 6, ballInOver: 6, runsOffBat: 1, striker: 'B', nonStriker: 'A' }),
    ];

    const sb = deriveScoreboard(balls, baseMeta);
    expect(sb.overs).toBe('1.0');
    expect(sb.striker?.name).toBe('B');
    expect(sb.nonStriker?.name).toBe('A');
    expect(sb.predictableOver).toEqual({ innings: 1, over: 2 });
  });

  it('excludes byes and leg-byes from bowler runs and credits wickets except run out', () => {
    const balls: BallRecord[] = [
      makeBall({ seq: 1, ballInOver: 1, extrasType: 'bye', extrasRuns: 2, legal: true }),
      makeBall({ seq: 2, ballInOver: 2, extrasType: 'legbye', extrasRuns: 1, legal: true }),
      makeBall({ seq: 3, ballInOver: 3, wicketType: 'bowled', dismissedPlayer: 'Rohan Kulkarni', legal: true }),
      makeBall({ seq: 4, ballInOver: 4, wicketType: 'run out', dismissedPlayer: 'Devansh Nair', legal: true }),
    ];

    const sb = deriveScoreboard(balls, baseMeta);
    expect(sb.runs).toBe(3);
    expect(sb.wickets).toBe(2);
    expect(sb.currentBowler?.runs).toBe(0);
    expect(sb.currentBowler?.wickets).toBe(1);
    expect(sb.innings1.fallOfWickets).toHaveLength(2);
  });

  it('detects innings end at 10 wickets and computes target/required rate in innings 2', () => {
    const inn1Balls: BallRecord[] = [];
    for (let i = 1; i <= 10; i++) {
      inn1Balls.push(
        makeBall({
          seq: i,
          innings: 1,
          over: i <= 6 ? 1 : 2,
          ballInOver: i <= 6 ? i : i - 6,
          striker: `Bat${i}`,
          nonStriker: `Bat${i + 1}`,
          runsOffBat: 0,
          wicketType: 'caught',
          dismissedPlayer: `Bat${i}`,
          legal: true,
        })
      );
    }
    const inn2Balls: BallRecord[] = [
      makeBall({
        seq: 11,
        innings: 2,
        over: 1,
        ballInOver: 1,
        striker: 'Chase1',
        nonStriker: 'Chase2',
        bowler: 'Bowl1',
        runsOffBat: 1,
        legal: true,
      }),
    ];

    const sb = deriveScoreboard([...inn1Balls, ...inn2Balls], { ...baseMeta, oversLimit: 2 });
    expect(sb.innings1.completed).toBe(true);
    expect(sb.target).toBe(1);
    expect(sb.currentInnings).toBe(2);
    expect(sb.innings2?.completed).toBe(true);
    expect(sb.result).toBe('Highland Rovers won by 10 wickets');
  });

  it('isolates cycles so previous demo loops never contaminate the current score', () => {
    const balls: BallRecord[] = [
      makeBall({ seq: 1, cycle: 1, runsOffBat: 6 }),
      makeBall({ seq: 2, cycle: 2, runsOffBat: 1 }),
    ];

    const c2 = deriveScoreboard(balls, { ...baseMeta, cycle: 2 });
    expect(c2.runs).toBe(1);
    expect(c2.sixes).toBe(0);
    expect(c2.lastSeq).toBe(2);
  });

  it('produces identical deterministic T20 scripts for the same seed and stable eventKeys', () => {
    const a = getMatchScript(202601, 20);
    const b = getMatchScript(202601, 20);
    expect(a.length).toBeGreaterThan(100);
    expect(a).toEqual(b);

    // Every scripted ball produces a valid scoreboard with no negative numbers or >10 wickets.
    const records: BallRecord[] = a.map((d, idx) => ({
      ...d,
      matchId: 'demo',
      cycle: 1,
      seq: idx + 1,
      ts: '2026-12-26T00:00:00.000Z',
    }));
    const sb = deriveScoreboard(records, baseMeta);
    expect(sb.innings1.wickets).toBeLessThanOrEqual(10);
    expect(sb.innings1.legalBalls).toBeLessThanOrEqual(120);
    expect(sb.innings2?.wickets ?? 0).toBeLessThanOrEqual(10);
    expect(sb.result).not.toBeNull();
  });
});
