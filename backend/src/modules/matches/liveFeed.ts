import { config } from '../../config.js';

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

const CACHE_TTL_MS = 60_000;
let cached: { expiresAt: number; data: LiveFeedResponse } | null = null;

function classifyMatch(m: { matchStarted?: boolean; matchEnded?: boolean }): 'live' | 'upcoming' | 'completed' {
  if (m.matchEnded) return 'completed';
  if (m.matchStarted) return 'live';
  return 'upcoming';
}

/**
 * Fetches real-world Live, Upcoming, and Completed cricket matches from CricketData.org (CricAPI).
 * Never invents fake matches: if CRICKET_API_KEY is unset or no matches are live, it reports that honestly.
 */
export async function fetchRealWorldMatches(): Promise<LiveFeedResponse> {
  const apiKey = config.CRICKET_API_KEY.trim();
  if (!apiKey) {
    return {
      configured: false,
      live: [],
      upcoming: [],
      completed: [],
      message: 'Real-world live match feed is not connected yet. Add CRICKET_API_KEY in backend/.env to load live, upcoming, and completed international/league scores.',
      fetchedAt: new Date().toISOString(),
    };
  }

  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const url = `https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(apiKey)}&offset=0`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      status?: string;
      reason?: string;
      data?: Array<{
        id: string;
        name: string;
        matchType?: string;
        status?: string;
        venue?: string;
        dateTimeGMT?: string;
        teams?: string[];
        score?: Array<{ inning: string; r: number; w: number; o: number }>;
        matchStarted?: boolean;
        matchEnded?: boolean;
      }>;
    };

    if (body.status !== 'success' || !Array.isArray(body.data)) {
      return {
        configured: true,
        live: [],
        upcoming: [],
        completed: [],
        message: 'No real-world match data is available right now.',
        fetchedAt: new Date().toISOString(),
      };
    }

    const mapped: LiveFeedMatch[] = body.data.map((m) => ({
      id: m.id,
      name: m.name,
      matchType: (m.matchType ?? '').toUpperCase(),
      status: m.status ?? '',
      venue: m.venue ?? '',
      dateTimeGMT: m.dateTimeGMT ?? '',
      teams: m.teams ?? [],
      score: Array.isArray(m.score) ? m.score : [],
      state: classifyMatch(m),
    }));

    const live = mapped.filter((m) => m.state === 'live');
    const upcoming = mapped.filter((m) => m.state === 'upcoming');
    const completed = mapped.filter((m) => m.state === 'completed');

    const response: LiveFeedResponse = {
      configured: true,
      live,
      upcoming,
      completed,
      message: live.length === 0 ? 'No real-world match is currently live.' : null,
      fetchedAt: new Date().toISOString(),
    };

    cached = { expiresAt: Date.now() + CACHE_TTL_MS, data: response };
    return response;
  } catch {
    return {
      configured: true,
      live: [],
      upcoming: [],
      completed: [],
      message: 'Could not refresh real-world matches right now. Please retry shortly.',
      fetchedAt: new Date().toISOString(),
    };
  }
}
