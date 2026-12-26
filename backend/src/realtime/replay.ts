import type { BallRecord } from '../engine/script.js';

export interface ReplaySender {
  send(payload: string): void;
  isOpen(): boolean;
}

export interface BallWirePayload {
  type: 'ball';
  seq: number;
  emittedAt: number;
  ball: BallRecord;
}

export function serializeBallEvent(ball: BallRecord, emittedAt = Date.now()): string {
  const payload: BallWirePayload = {
    type: 'ball',
    seq: ball.seq,
    emittedAt,
    ball,
  };
  return JSON.stringify(payload);
}

interface BufferedEvent {
  seq: number | null;
  raw: string;
}

/**
 * Subscribe-buffer-replay-flush controller for a single WebSocket client.
 * Guarantees gap-free, duplicate-free delivery even if live balls arrive
 * while the Postgres replay query is in flight.
 */
export class ReplaySession {
  private replaying = true;
  private readonly buffer: BufferedEvent[] = [];
  private lastSentSeq = 0;

  constructor(private readonly sender: ReplaySender, initialSince: number) {
    this.lastSentSeq = Math.max(0, initialSince);
  }

  /**
   * Call for every live serialized message published for this match.
   * While replay is running, messages are buffered in arrival order.
   */
  pushLive(raw: string, seq: number | null): void {
    if (!this.sender.isOpen()) return;
    if (this.replaying) {
      this.buffer.push({ seq, raw });
      return;
    }
    this.sendIfNew(raw, seq);
  }

  /**
   * Run DB replay, emit missed balls ascending, then flush any buffered live events.
   * Throws if fetchMissed fails so the caller can close the socket and let the client retry with `since`.
   */
  async runReplay(fetchMissed: (since: number) => Promise<BallRecord[]>): Promise<void> {
    const missed = await fetchMissed(this.lastSentSeq);
    if (!this.sender.isOpen()) return;

    const sorted = [...missed].sort((a, b) => a.seq - b.seq);
    for (const ball of sorted) {
      if (!this.sender.isOpen()) return;
      if (ball.seq > this.lastSentSeq) {
        this.sender.send(serializeBallEvent(ball));
        this.lastSentSeq = ball.seq;
      }
    }

    this.replaying = false;
    while (this.buffer.length > 0 && this.sender.isOpen()) {
      const next = this.buffer.shift()!;
      this.sendIfNew(next.raw, next.seq);
    }
  }

  private sendIfNew(raw: string, seq: number | null): void {
    if (!this.sender.isOpen()) return;
    if (seq !== null) {
      if (seq <= this.lastSentSeq) return;
      this.lastSentSeq = seq;
    }
    this.sender.send(raw);
  }

  getLastSentSeq(): number {
    return this.lastSentSeq;
  }
}
