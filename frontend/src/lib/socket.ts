import { apiGet } from './api.ts';
import type { BallRecord } from './types.ts';

export type SocketStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface MatchSocketOptions {
  matchId: string;
  initialSince?: number;
  onStatus: (status: SocketStatus) => void;
  onBall: (ball: BallRecord) => void;
  onEvent?: (event: { type: string; [key: string]: unknown }) => void;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const WS_BASE = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

function deriveWsBase(): string {
  if (WS_BASE) return WS_BASE;
  if (API_BASE) {
    if (API_BASE.startsWith('https://')) return `wss://${API_BASE.slice('https://'.length)}`;
    if (API_BASE.startsWith('http://')) return `ws://${API_BASE.slice('http://'.length)}`;
    return API_BASE;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}

function buildWsUrl(matchId: string, since: number): string {
  return `${deriveWsBase()}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

/**
 * WebSocket client with:
 * - lastSeq tracking and duplicate filtering
 * - gap detection that triggers an HTTP catch-up fetch
 * - exponential backoff + jitter reconnects
 */
export class MatchSocketClient {
  private ws: WebSocket | null = null;
  private lastSeq: number;
  private attempt = 0;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  private catchingUp = false;

  constructor(private readonly opts: MatchSocketOptions) {
    this.lastSeq = Math.max(0, opts.initialSince ?? 0);
  }

  start(): void {
    this.closedByUser = false;
    this.connect(false);
  }

  stop(): void {
    this.closedByUser = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close(1000, 'Client closed');
      this.ws = null;
    }
  }

  getLastSeq(): number {
    return this.lastSeq;
  }

  syncSince(seq: number): void {
    if (seq > this.lastSeq) {
      this.lastSeq = seq;
    }
  }

  private connect(isRetry: boolean): void {
    if (this.closedByUser) return;
    this.opts.onStatus(isRetry ? 'reconnecting' : 'connecting');

    const url = buildWsUrl(this.opts.matchId, this.lastSeq);
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.closedByUser) {
        socket.close();
        return;
      }
      this.attempt = 0;
      this.opts.onStatus('live');
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          seq?: number;
          ball?: BallRecord;
          [key: string]: unknown;
        };

        if (msg.type === 'ball' && msg.ball && typeof msg.seq === 'number') {
          // Ignore duplicates already processed.
          if (msg.seq <= this.lastSeq) return;

          // Gap detection: if a sequence number was skipped, fetch missing balls immediately.
          if (this.lastSeq > 0 && msg.seq > this.lastSeq + 1) {
            void this.catchUpFromHttp();
          }

          this.lastSeq = msg.seq;
          this.opts.onBall(msg.ball);
          return;
        }

        if (msg.type && this.opts.onEvent) {
          this.opts.onEvent(msg as { type: string; [key: string]: unknown });
        }
      } catch {
        // Ignore malformed frames.
      }
    };

    socket.onclose = () => {
      if (this.closedByUser) return;
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      socket.close();
    };
  }

  private scheduleReconnect(): void {
    this.attempt += 1;
    this.opts.onStatus(this.attempt >= 4 ? 'offline' : 'reconnecting');

    const baseDelay = Math.min(15_000, 500 * Math.pow(1.8, this.attempt - 1));
    const jitter = baseDelay * (0.75 + Math.random() * 0.5); // ±25% jitter
    const delayMs = Math.round(jitter);

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }
    this.reconnectTimer = window.setTimeout(() => {
      this.connect(true);
    }, delayMs);
  }

  private async catchUpFromHttp(): Promise<void> {
    if (this.catchingUp) return;
    this.catchingUp = true;
    try {
      const data = await apiGet<{ balls: BallRecord[] }>(
        `/api/matches/${encodeURIComponent(this.opts.matchId)}/balls?since=${this.lastSeq}`
      );
      for (const ball of data.balls) {
        if (ball.seq > this.lastSeq) {
          this.lastSeq = ball.seq;
          this.opts.onBall(ball);
        }
      }
    } catch {
      // Next reconnect will replay missed balls with `since`.
    } finally {
      this.catchingUp = false;
    }
  }
}
