export type ExtrasType = 'wide' | 'noball' | 'bye' | 'legbye' | null;

export interface BallRecord {
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  over: number; // 1-based over number
  ballInOver: number; // 1-based delivery count in the over (includes wides/no-balls)
  striker: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extrasType: ExtrasType;
  extrasRuns: number;
  wicketType: string | null;
  dismissedPlayer: string | null;
  legal: boolean;
  commentary?: string | null;
  eventKey: string;
  ts: string;
}

export interface TeamRoster {
  name: string;
  shortName: string;
  batters: string[];
  bowlers: string[];
}

export const DEMO_TEAM_A: TeamRoster = {
  name: 'Coastal Strikers',
  shortName: 'CST',
  batters: [
    'Rohan Kulkarni',
    'Devansh Nair',
    'Kabir Deshmukh',
    'Arjun Menon',
    'Siddharth Rao',
    'Nikhil Verma',
    'Pranav Joshi',
    'Tushar Patil',
    'Harshvardhan Gill',
    'Aniket Sharma',
    'Vikramaditya Sen',
  ],
  bowlers: [
    'Harshvardhan Gill',
    'Aniket Sharma',
    'Vikramaditya Sen',
    'Tushar Patil',
    'Pranav Joshi',
  ],
};

export const DEMO_TEAM_B: TeamRoster = {
  name: 'Highland Rovers',
  shortName: 'HLR',
  batters: [
    'Aarav Bhatia',
    'Karan Malhotra',
    'Ishaan Kapoor',
    'Raghav Iyer',
    'Varun Khanna',
    'Mohit Bansal',
    'Samarth Hegde',
    'Kunal Chatterjee',
    'Deepak Negi',
    'Yashwant Solanki',
    'Rajeev Pillai',
  ],
  bowlers: [
    'Deepak Negi',
    'Yashwant Solanki',
    'Rajeev Pillai',
    'Kunal Chatterjee',
    'Samarth Hegde',
  ],
};

export interface ScriptedDelivery {
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extrasType: ExtrasType;
  extrasRuns: number;
  wicketType: string | null;
  dismissedPlayer: string | null;
  legal: boolean;
  eventKey: string;
}

/** Deterministic PRNG (Mulberry32) so every seeded match script is reproducible. */
export function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DeliveryOutcome {
  runsOffBat: number;
  extrasType: ExtrasType;
  extrasRuns: number;
  wicketType: string | null;
  legal: boolean;
}

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught', 'run out', 'stumped'];

function pickOutcome(rand: () => number, over: number, oversLimit: number): DeliveryOutcome {
  const r = rand();
  const isPowerplay = over <= Math.min(6, Math.ceil(oversLimit * 0.3));
  const isDeath = over > oversLimit - 4;

  // Slightly more boundaries & wickets at death, steady scoring in middle overs.
  if (r < (isDeath ? 0.08 : 0.055)) {
    const wt = WICKET_TYPES[Math.floor(rand() * WICKET_TYPES.length)]!;
    return { runsOffBat: 0, extrasType: null, extrasRuns: 0, wicketType: wt, legal: true };
  }
  if (r < (isDeath ? 0.12 : 0.095)) {
    return { runsOffBat: 0, extrasType: 'wide', extrasRuns: 1, wicketType: null, legal: false };
  }
  if (r < (isDeath ? 0.14 : 0.115)) {
    const batRuns = rand() < 0.35 ? 4 : rand() < 0.65 ? 1 : 0;
    return { runsOffBat: batRuns, extrasType: 'noball', extrasRuns: 1, wicketType: null, legal: false };
  }
  if (r < 0.145) {
    const extra = rand() < 0.7 ? 'legbye' : 'bye';
    return { runsOffBat: 0, extrasType: extra, extrasRuns: rand() < 0.8 ? 1 : 2, wicketType: null, legal: true };
  }

  const s = rand();
  if (isDeath) {
    if (s < 0.24) return { runsOffBat: 0, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.50) return { runsOffBat: 1, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.66) return { runsOffBat: 2, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.70) return { runsOffBat: 3, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.87) return { runsOffBat: 4, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    return { runsOffBat: 6, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  }
  if (isPowerplay) {
    if (s < 0.36) return { runsOffBat: 0, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.64) return { runsOffBat: 1, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.74) return { runsOffBat: 2, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    if (s < 0.92) return { runsOffBat: 4, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
    return { runsOffBat: 6, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  }

  if (s < 0.30) return { runsOffBat: 0, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  if (s < 0.68) return { runsOffBat: 1, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  if (s < 0.82) return { runsOffBat: 2, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  if (s < 0.85) return { runsOffBat: 3, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  if (s < 0.95) return { runsOffBat: 4, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
  return { runsOffBat: 6, extrasType: null, extrasRuns: 0, wicketType: null, legal: true };
}

function buildInningsScript(opts: {
  innings: 1 | 2;
  batting: TeamRoster;
  bowling: TeamRoster;
  oversLimit: number;
  target: number | null;
  rand: () => number;
  seed: number;
}): { deliveries: ScriptedDelivery[]; runs: number } {
  const deliveries: ScriptedDelivery[] = [];
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let over = 1;
  let ballInOver = 0;
  let striker = opts.batting.batters[0]!;
  let nonStriker = opts.batting.batters[1]!;
  let nextBatterIdx = 2;

  const maxLegalBalls = opts.oversLimit * 6;

  while (legalBalls < maxLegalBalls && wickets < 10) {
    if (opts.target !== null && runs >= opts.target) break;

    const bowler = opts.bowling.bowlers[(over - 1) % opts.bowling.bowlers.length]!;
    ballInOver += 1;

    const outcome = pickOutcome(opts.rand, over, opts.oversLimit);
    const totalBallRuns = outcome.runsOffBat + outcome.extrasRuns;

    let dismissedPlayer: string | null = null;
    if (outcome.wicketType) {
      wickets += 1;
      dismissedPlayer = outcome.wicketType === 'run out' && opts.rand() < 0.25 ? nonStriker : striker;
    }

    const eventKey = `s${opts.seed}:i${opts.innings}:o${over}:b${ballInOver}:${outcome.runsOffBat}:${outcome.extrasType ?? 'none'}:${outcome.extrasRuns}:${outcome.wicketType ?? 'none'}`;

    deliveries.push({
      innings: opts.innings,
      over,
      ballInOver,
      striker,
      nonStriker,
      bowler,
      runsOffBat: outcome.runsOffBat,
      extrasType: outcome.extrasType,
      extrasRuns: outcome.extrasRuns,
      wicketType: outcome.wicketType,
      dismissedPlayer,
      legal: outcome.legal,
      eventKey,
    });

    runs += totalBallRuns;

    // Replace dismissed batter before strike rotation checks.
    if (dismissedPlayer && wickets < 10 && nextBatterIdx < opts.batting.batters.length) {
      const incoming = opts.batting.batters[nextBatterIdx]!;
      nextBatterIdx += 1;
      if (dismissedPlayer === striker) striker = incoming;
      else nonStriker = incoming;
    }

    // Rotate strike on odd runs scored off bat, byes, or leg-byes.
    const runsForStrike =
      outcome.extrasType === 'wide' || outcome.extrasType === 'noball'
        ? outcome.runsOffBat
        : outcome.runsOffBat + outcome.extrasRuns;

    if (runsForStrike % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (outcome.legal) {
      legalBalls += 1;
      if (legalBalls % 6 === 0) {
        // Rotate strike at the end of every completed over.
        [striker, nonStriker] = [nonStriker, striker];
        over += 1;
        ballInOver = 0;
      }
    }
  }

  return { deliveries, runs };
}

/** Cache generated scripts per seed+oversLimit so looping the demo match is instant. */
const scriptCache = new Map<string, ScriptedDelivery[]>();

export function getMatchScript(seed: number, oversLimit = 20): ScriptedDelivery[] {
  const key = `${seed}:${oversLimit}`;
  const cached = scriptCache.get(key);
  if (cached) return cached;

  const rand = createPrng(seed);
  const first = buildInningsScript({
    innings: 1,
    batting: DEMO_TEAM_A,
    bowling: DEMO_TEAM_B,
    oversLimit,
    target: null,
    rand,
    seed,
  });

  const second = buildInningsScript({
    innings: 2,
    batting: DEMO_TEAM_B,
    bowling: DEMO_TEAM_A,
    oversLimit,
    target: first.runs + 1,
    rand,
    seed,
  });

  const full = [...first.deliveries, ...second.deliveries];
  scriptCache.set(key, full);
  return full;
}
