import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { BallRecord } from '../engine/script.js';
import { AppError } from '../middleware/error.js';
import { getBallsSince } from '../modules/matches/matches.service.js';
import { getPubSub, matchChannel } from './pubsub.js';
import { ReplaySession, serializeBallEvent } from './replay.js';

const HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_BUFFERED_BYTES = 256 * 1024; // 256 KB slow-consumer cutoff

interface LiveSocket extends WebSocket {
  isAlive: boolean;
  matchId: string;
  session: ReplaySession;
  unsubscribeMatch?: () => void;
}

export interface HubMetrics {
  connectedClients: number;
  clientsByMatch: Record<string, number>;
  broadcastCount: number;
  slowDisconnects: number;
  errorCount: number;
}

export interface RealtimeHub {
  wss: WebSocketServer;
  publishBall(matchId: string, ball: BallRecord): Promise<void>;
  publishMatchEvent(matchId: string, event: { type: string; seq?: number | null; [key: string]: unknown }): Promise<void>;
  getMetrics(): HubMetrics;
  close(): Promise<void>;
}

export interface AttachHubOptions {
  fetchMissedBalls?: (matchId: string, since: number) => Promise<BallRecord[]>;
  heartbeatMs?: number;
  maxBufferedBytes?: number;
}

function parseConnectionParams(rawUrl: string | undefined): { matchId: string; since: number } | null {
  try {
    const parsed = new URL(rawUrl ?? '/', 'http://localhost');
    if (parsed.pathname !== '/ws') return null;

    const matchId = parsed.searchParams.get('matchId')?.trim() ?? '';
    if (!matchId || matchId.length > 80) return null;

    const sinceRaw = parsed.searchParams.get('since') ?? '0';
    const since = Number(sinceRaw);
    if (!Number.isInteger(since) || since < 0) return null;

    return { matchId, since };
  } catch {
    return null;
  }
}

let activeMetricsGetter: (() => HubMetrics) | null = null;

export function getActiveHubMetrics(): HubMetrics {
  if (activeMetricsGetter) return activeMetricsGetter();
  return {
    connectedClients: 0,
    clientsByMatch: {},
    broadcastCount: 0,
    slowDisconnects: 0,
    errorCount: 0,
  };
}

export function attachRealtimeHub(server: http.Server, opts?: AttachHubOptions): RealtimeHub {
  const fetchMissed = opts?.fetchMissedBalls ?? getBallsSince;
  const heartbeatMs = opts?.heartbeatMs ?? HEARTBEAT_INTERVAL_MS;
  const maxBufferedBytes = opts?.maxBufferedBytes ?? MAX_BUFFERED_BYTES;

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 32 * 1024,
  });

  const matchClients = new Map<string, Set<LiveSocket>>();
  const matchUnsubs = new Map<string, () => void>();
  let broadcastCount = 0;
  let slowDisconnects = 0;
  let errorCount = 0;

  function ensureMatchSubscription(matchId: string): void {
    if (matchUnsubs.has(matchId)) return;
    const channel = matchChannel(matchId);
    const unsub = getPubSub().subscribe(channel, (_ch, raw) => {
      const clients = matchClients.get(matchId);
      if (!clients || clients.size === 0) return;

      let seq: number | null = null;
      try {
        const parsed = JSON.parse(raw) as { type?: string; seq?: unknown };
        if (parsed.type === 'ball' && typeof parsed.seq === 'number') {
          seq = parsed.seq;
        }
      } catch {
        // Leave seq null for non-ball payloads.
      }

      broadcastCount += 1;
      for (const client of clients) {
        if (client.readyState !== WebSocket.OPEN) continue;
        if (client.bufferedAmount > maxBufferedBytes) {
          slowDisconnects += 1;
          client.close(1013, 'Slow consumer, reconnect with since');
          continue;
        }
        client.session.pushLive(raw, seq);
      }
    });
    matchUnsubs.set(matchId, unsub);
  }

  function removeClient(socket: LiveSocket): void {
    const clients = matchClients.get(socket.matchId);
    if (!clients) return;
    clients.delete(socket);
    if (clients.size === 0) {
      matchClients.delete(socket.matchId);
      const unsub = matchUnsubs.get(socket.matchId);
      if (unsub) {
        unsub();
        matchUnsubs.delete(socket.matchId);
      }
    }
  }

  wss.on('connection', (rawSocket, req) => {
    const params = parseConnectionParams(req.url);
    if (!params) {
      rawSocket.close(1008, 'Invalid matchId or since parameter');
      return;
    }

    const socket = rawSocket as LiveSocket;
    socket.isAlive = true;
    socket.matchId = params.matchId;

    const sender = {
      isOpen: () => socket.readyState === WebSocket.OPEN,
      send: (payload: string) => {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > maxBufferedBytes) {
          slowDisconnects += 1;
          socket.close(1013, 'Slow consumer, reconnect with since');
          return;
        }
        socket.send(payload);
      },
    };

    socket.session = new ReplaySession(sender, params.since);

    // 1. Subscribe FIRST so live events emitted during the DB replay are buffered.
    ensureMatchSubscription(params.matchId);
    let clients = matchClients.get(params.matchId);
    if (!clients) {
      clients = new Set();
      matchClients.set(params.matchId, clients);
    }
    clients.add(socket);

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('close', () => {
      removeClient(socket);
    });

    socket.on('error', () => {
      errorCount += 1;
      removeClient(socket);
    });

    // 2. Replay missed balls from Postgres ascending, then flush the live buffer.
    void socket.session
      .runReplay((since) => fetchMissed(params.matchId, since))
      .catch((err) => {
        errorCount += 1;
        if (err instanceof AppError && err.statusCode === 404) {
          socket.close(1008, 'Match not found');
          return;
        }
        socket.close(1011, 'Replay unavailable, retry shortly');
      });
  });

  // Heartbeat ping/pong to prune dead TCP connections.
  const heartbeat = setInterval(() => {
    for (const rawSocket of wss.clients) {
      const socket = rawSocket as LiveSocket;
      if (!socket.isAlive) {
        removeClient(socket);
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, heartbeatMs);
  heartbeat.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  const getMetrics = (): HubMetrics => {
    const clientsByMatch: Record<string, number> = {};
    let connectedClients = 0;
    for (const [matchId, set] of matchClients.entries()) {
      clientsByMatch[matchId] = set.size;
      connectedClients += set.size;
    }
    return {
      connectedClients,
      clientsByMatch,
      broadcastCount,
      slowDisconnects,
      errorCount,
    };
  };

  activeMetricsGetter = getMetrics;

  return {
    wss,
    async publishBall(matchId: string, ball: BallRecord): Promise<void> {
      // Serialize ONCE and fan out the exact same JSON string to every socket.
      const serialized = serializeBallEvent(ball);
      await getPubSub().publish(matchChannel(matchId), serialized);
    },
    async publishMatchEvent(matchId, event): Promise<void> {
      const serialized = JSON.stringify(event);
      await getPubSub().publish(matchChannel(matchId), serialized);
    },
    getMetrics,
    async close(): Promise<void> {
      if (activeMetricsGetter === getMetrics) activeMetricsGetter = null;
      clearInterval(heartbeat);
      for (const unsub of matchUnsubs.values()) unsub();
      matchUnsubs.clear();
      matchClients.clear();
      for (const client of wss.clients) {
        client.close(1001, 'Server shutting down, reconnect with since');
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}
