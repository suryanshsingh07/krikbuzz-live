import type { BallRecord } from './script.js';

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noballs: number;
}

export interface ExtrasBreakdown {
  total: number;
  wide: number;
  noball: number;
  bye: number;
  legbye: number;
}

export interface OverBallChip {
  seq: number;
  label: string;
  kind: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'wide' | 'noball';
  runs: number;
  legal: boolean;
}

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  overs: string;
  player: string;
  kind: string;
}

export interface InningsScore {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: ExtrasBreakdown;
  fours: number;
  sixes: number;
  completed: boolean;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
}

export interface MatchMeta {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: 'scheduled' | 'live' | 'innings_break' | 'completed' | 'cancelled';
  cycle: number;
  oversLimit: number;
}

export interface Scoreboard {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchMeta['status'];
  cycle: number;
  oversLimit: number;
  lastSeq: number;
  currentInnings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRuns: number | null;
  ballsRemaining: number | null;
  requiredRate: number | null;
  extras: ExtrasBreakdown;
  fours: number;
  sixes: number;
  striker: BatterStats | null;
  nonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
  partnership: {
    runs: number;
    balls: number;
    batter1: string | null;
    batter2: string | null;
  };
  currentOver: number;
  currentOverBalls: OverBallChip[];
  lastOver: {
    innings: 1 | 2;
    over: number;
    runs: number;
    wickets: number;
  } | null;
  predictableOver: {
    innings: 1 | 2;
    over: number;
  };
  result: string | null;
  innings1: InningsScore;
  innings2: InningsScore | null;
}

export function formatOvers(legalBalls: number): string {
  const completed = Math.floor(legalBalls / 6);
  const remainder = legalBalls % 6;
  return `${completed}.${remainder}`;
}

export function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function toOverBallChip(ball: BallRecord): OverBallChip {
  const runs = ball.runsOffBat + ball.extrasRuns;
  if (ball.wicketType) {
    return { seq: ball.seq, label: 'W', kind: 'wicket', runs, legal: ball.legal };
  }
  if (ball.extrasType === 'wide') {
    const label = ball.extrasRuns > 1 ? `Wd+${ball.extrasRuns - 1}` : 'Wd';
    return { seq: ball.seq, label, kind: 'wide', runs, legal: false };
  }
  if (ball.extrasType === 'noball') {
    const label = ball.runsOffBat > 0 ? `Nb+${ball.runsOffBat}` : 'Nb';
    return { seq: ball.seq, label, kind: 'noball', runs, legal: false };
  }
  if (ball.runsOffBat === 4) {
    return { seq: ball.seq, label: '4', kind: 'four', runs, legal: ball.legal };
  }
  if (ball.runsOffBat === 6) {
    return { seq: ball.seq, label: '6', kind: 'six', runs, legal: ball.legal };
  }
  if (runs === 0) {
    return { seq: ball.seq, label: '•', kind: 'dot', runs: 0, legal: ball.legal };
  }
  const suffix = ball.extrasType === 'bye' ? 'b' : ball.extrasType === 'legbye' ? 'lb' : '';
  return { seq: ball.seq, label: `${runs}${suffix}`, kind: 'run', runs, legal: ball.legal };
}

function emptyInnings(innings: 1 | 2, battingTeam: string, bowlingTeam: string): InningsScore {
  return {
    innings,
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    extras: { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 },
    fours: 0,
    sixes: 0,
    completed: false,
    batters: [],
    bowlers: [],
    fallOfWickets: [],
  };
}

function reduceInnings(
  balls: BallRecord[],
  innings: 1 | 2,
  battingTeam: string,
  bowlingTeam: string,
  oversLimit: number,
  target: number | null
): {
  score: InningsScore;
  strikerName: string | null;
  nonStrikerName: string | null;
  currentBowlerName: string | null;
  partnershipRuns: number;
  partnershipBalls: number;
} {
  const score = emptyInnings(innings, battingTeam, bowlingTeam);
  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, BowlerStats>();

  const ensureBatter = (name: string): BatterStats => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false, dismissal: null };
      batterMap.set(name, entry);
      score.batters.push(entry);
    }
    return entry;
  };

  const ensureBowler = (name: string): BowlerStats => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = { name, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, economy: 0, wides: 0, noballs: 0 };
      bowlerMap.set(name, entry);
      score.bowlers.push(entry);
    }
    return entry;
  };

  let partnershipRuns = 0;
  let partnershipBalls = 0;
  let strikerName: string | null = null;
  let nonStrikerName: string | null = null;
  let currentBowlerName: string | null = null;

  for (const ball of balls) {
    const batter = ensureBatter(ball.striker);
    ensureBatter(ball.nonStriker);
    const bowler = ensureBowler(ball.bowler);

    const ballTotal = ball.runsOffBat + ball.extrasRuns;
    score.runs += ballTotal;
    partnershipRuns += ballTotal;

    // Batter runs & balls faced (wides do not count as balls faced).
    batter.runs += ball.runsOffBat;
    if (ball.extrasType !== 'wide') {
      batter.balls += 1;
    }
    if (ball.runsOffBat === 4) {
      batter.fours += 1;
      score.fours += 1;
    } else if (ball.runsOffBat === 6) {
      batter.sixes += 1;
      score.sixes += 1;
    }

    // Extras breakdown.
    if (ball.extrasType) {
      score.extras.total += ball.extrasRuns;
      score.extras[ball.extrasType] += ball.extrasRuns;
    }

    // Bowler runs exclude byes and leg-byes.
    if (ball.extrasType === 'wide') {
      bowler.runs += ball.extrasRuns;
      bowler.wides += 1;
    } else if (ball.extrasType === 'noball') {
      bowler.runs += ball.runsOffBat + ball.extrasRuns;
      bowler.noballs += 1;
    } else {
      bowler.runs += ball.runsOffBat;
    }

    if (ball.legal) {
      score.legalBalls += 1;
      bowler.legalBalls += 1;
      partnershipBalls += 1;
    }

    // Wicket handling (run outs don't credit bowler).
    if (ball.wicketType) {
      score.wickets += 1;
      const outName = ball.dismissedPlayer ?? ball.striker;
      const outBatter = ensureBatter(outName);
      outBatter.out = true;
      outBatter.dismissal = `${ball.wicketType}${ball.wicketType === 'run out' ? '' : ` b ${ball.bowler}`}`;
      if (ball.wicketType !== 'run out') {
        bowler.wickets += 1;
      }
      score.fallOfWickets.push({
        wicketNumber: score.wickets,
        runs: score.runs,
        overs: formatOvers(score.legalBalls),
        player: outName,
        kind: ball.wicketType,
      });
      partnershipRuns = 0;
      partnershipBalls = 0;
    }

    // Update strike tracking to reflect next delivery posture.
    let nextStriker = ball.striker;
    let nextNonStriker = ball.nonStriker;
    const runsForStrike =
      ball.extrasType === 'wide' || ball.extrasType === 'noball'
        ? ball.runsOffBat
        : ball.runsOffBat + ball.extrasRuns;
    if (runsForStrike % 2 === 1) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }
    if (ball.legal && score.legalBalls % 6 === 0) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    strikerName = nextStriker;
    nonStrikerName = nextNonStriker;
    currentBowlerName = ball.bowler;
  }

  for (const b of score.batters) {
    b.strikeRate = b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(2)) : 0;
  }
  for (const bw of score.bowlers) {
    bw.overs = formatOvers(bw.legalBalls);
    bw.economy = calcRunRate(bw.runs, bw.legalBalls);
  }

  score.overs = formatOvers(score.legalBalls);
  score.runRate = calcRunRate(score.runs, score.legalBalls);

  const reachedMaxOvers = score.legalBalls >= oversLimit * 6;
  const allOut = score.wickets >= 10;
  const chasedTarget = target !== null && score.runs >= target;
  score.completed = reachedMaxOvers || allOut || chasedTarget;

  return { score, strikerName, nonStrikerName, currentBowlerName, partnershipRuns, partnershipBalls };
}

/**
 * Pure scoreboard reducer: the single source of truth used by server, tests, and AI summaries.
 */
export function deriveScoreboard(allBalls: BallRecord[], meta: MatchMeta): Scoreboard {
  // Strictly isolate balls to the requested match cycle.
  const cycleBalls = allBalls
    .filter((b) => b.cycle === meta.cycle)
    .sort((a, b) => a.seq - b.seq);

  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const inn1 = reduceInnings(inn1Balls, 1, meta.teamA, meta.teamB, meta.oversLimit, null);
  const target = inn1.score.completed || inn2Balls.length > 0 ? inn1.score.runs + 1 : null;
  const inn2 =
    inn2Balls.length > 0 || inn1.score.completed
      ? reduceInnings(inn2Balls, 2, meta.teamB, meta.teamA, meta.oversLimit, target)
      : null;

  const active = inn2 && inn2Balls.length > 0 ? inn2 : inn1;
  const currentInnings: 1 | 2 = inn2 && inn2Balls.length > 0 ? 2 : 1;
  const activeBalls = currentInnings === 2 ? inn2Balls : inn1Balls;

  const lastBall = activeBalls[activeBalls.length - 1] ?? null;
  const overallLastSeq = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1]!.seq : 0;

  // Show the active over (stays on the completed over briefly until the first ball of the next over arrives).
  const currentOver = activeBalls.length === 0 ? 1 : lastBall!.over;

  const currentOverBalls = activeBalls
    .filter((b) => b.over === currentOver)
    .map(toOverBallChip);

  // Predictable over: while over N has started, fans predict over N+1.
  let predictableInnings: 1 | 2 = currentInnings;
  let predictableOver = activeBalls.length === 0 ? 1 : lastBall!.over + 1;
  if (currentInnings === 1 && inn1.score.completed && inn2Balls.length === 0) {
    predictableInnings = 2;
    predictableOver = 1;
  }

  // Last completed over stats (or most recent over with balls).
  let lastOver: Scoreboard['lastOver'] = null;
  if (lastBall) {
    const completedOverNum =
      lastBall.legal && active.score.legalBalls % 6 === 0 ? lastBall.over : lastBall.over - 1;
    const targetOver = completedOverNum >= 1 ? completedOverNum : lastBall.over;
    const overBalls = activeBalls.filter((b) => b.over === targetOver);
    lastOver = {
      innings: currentInnings,
      over: targetOver,
      runs: overBalls.reduce((sum, b) => sum + b.runsOffBat + b.extrasRuns, 0),
      wickets: overBalls.filter((b) => Boolean(b.wicketType)).length,
    };
  }

  let requiredRuns: number | null = null;
  let ballsRemaining: number | null = null;
  let requiredRate: number | null = null;
  if (currentInnings === 2 && target !== null) {
    requiredRuns = Math.max(0, target - active.score.runs);
    ballsRemaining = Math.max(0, meta.oversLimit * 6 - active.score.legalBalls);
    requiredRate = requiredRuns > 0 && ballsRemaining > 0 ? calcRunRate(requiredRuns, ballsRemaining) : 0;
  }

  let result: string | null = null;
  if (inn2?.score.completed) {
    if (inn2.score.runs >= (target ?? Infinity)) {
      result = `${meta.teamB} won by ${10 - inn2.score.wickets} wicket${10 - inn2.score.wickets === 1 ? '' : 's'}`;
    } else if (inn2.score.runs === inn1.score.runs) {
      result = 'Match tied';
    } else {
      const margin = inn1.score.runs - inn2.score.runs;
      result = `${meta.teamA} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  const striker = active.strikerName
    ? active.score.batters.find((b) => b.name === active.strikerName && !b.out) ??
      active.score.batters.find((b) => b.name === active.strikerName) ??
      null
    : null;
  const nonStriker = active.nonStrikerName
    ? active.score.batters.find((b) => b.name === active.nonStrikerName && !b.out) ??
      active.score.batters.find((b) => b.name === active.nonStrikerName) ??
      null
    : null;
  const currentBowler = active.currentBowlerName
    ? active.score.bowlers.find((b) => b.name === active.currentBowlerName) ?? null
    : null;

  return {
    matchId: meta.matchId,
    title: meta.title,
    teamA: meta.teamA,
    teamB: meta.teamB,
    status: meta.status,
    cycle: meta.cycle,
    oversLimit: meta.oversLimit,
    lastSeq: overallLastSeq,
    currentInnings,
    battingTeam: active.score.battingTeam,
    bowlingTeam: active.score.bowlingTeam,
    runs: active.score.runs,
    wickets: active.score.wickets,
    legalBalls: active.score.legalBalls,
    overs: active.score.overs,
    runRate: active.score.runRate,
    target,
    requiredRuns,
    ballsRemaining,
    requiredRate,
    extras: active.score.extras,
    fours: active.score.fours,
    sixes: active.score.sixes,
    striker,
    nonStriker,
    currentBowler,
    partnership: {
      runs: active.partnershipRuns,
      balls: active.partnershipBalls,
      batter1: active.strikerName,
      batter2: active.nonStrikerName,
    },
    currentOver,
    currentOverBalls,
    lastOver,
    predictableOver: {
      innings: predictableInnings,
      over: predictableOver,
    },
    result,
    innings1: inn1.score,
    innings2: inn2 ? inn2.score : null,
  };
}
