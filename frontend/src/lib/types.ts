export type MatchStatus = 'scheduled' | 'live' | 'innings_break' | 'completed' | 'cancelled';

export interface PublicMatch {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
  startsAt: string;
  oversLimit: number;
  currentCycle: number;
  isDemo: boolean;
}

export interface MatchesResponse {
  matches: PublicMatch[];
  live: PublicMatch[];
  upcoming: PublicMatch[];
  completed: PublicMatch[];
}

export interface BallRecord {
  matchId: string;
  cycle: number;
  seq: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extrasType: 'wide' | 'noball' | 'bye' | 'legbye' | null;
  extrasRuns: number;
  wicketType: string | null;
  dismissedPlayer: string | null;
  legal: boolean;
  commentary?: string | null;
  ts: string;
}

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

export interface OverBallChip {
  seq: number;
  label: string;
  kind: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'wide' | 'noball';
  runs: number;
  legal: boolean;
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
  fours: number;
  sixes: number;
  completed: boolean;
  batters: BatterStats[];
  bowlers: BowlerStats[];
}

export interface Scoreboard {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: MatchStatus;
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
  extras: {
    total: number;
    wide: number;
    noball: number;
    bye: number;
    legbye: number;
  };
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
  innings1?: InningsScore;
  innings2?: InningsScore | null;
}

export interface MatchDetailResponse {
  match: PublicMatch;
  scoreboard: Scoreboard;
}

export interface LiveFeedMatch {
  id: string;
  name: string;
  matchType: string;
  status: string;
  venue: string;
  dateTimeGMT: string;
  teams: string[];
  score: Array<{
    inning: string;
    r: number;
    w: number;
    o: number;
  }>;
  state: 'live' | 'upcoming' | 'completed';
}

export interface LiveFeedResponse {
  configured: boolean;
  live: LiveFeedMatch[];
  upcoming: LiveFeedMatch[];
  completed: LiveFeedMatch[];
  message: string | null;
  fetchedAt: string;
}
