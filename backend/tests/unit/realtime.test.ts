import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { BallRecord } from '../../src/engine/script.js';
import { attachRealtimeHub, type RealtimeHub } from '../../src/realtime/hub.js';
import { ReplaySession, serializeBallEvent } from '../../src/realtime/replay.js';

function makeBall(seq: number): BallRecord {
  return {
    matchId: 'demo',
    cycle: 1,
    seq,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ballInOver: ((seq - 1) % 6) + 1,
    striker: 'Rohan Kulkarni',
    nonStriker: 'Devansh Nair',
    bowler: 'Deepak Negi',
    runsOffBat: seq % 4 === 0 ? 4 : 1,
    extrasType: null,
    extrasRuns: 0,
    wicketType: null,
    dismissedPlayer: null,
    legal: true,
    eventKey: `evt-${seq}`,
    ts: new Date().toISOString(),
  };
}

describe('ReplaySession buffer, ordering, and deduplication', () => {
  it('buffers live balls during async replay, replays ascending, and skips duplicates', async () => {
    const sent: number[] = [];
    const session = new ReplaySession(
      {
        isOpen: () => true,
        send: (raw) => {
          const parsed = JSON.parse(raw) as { seq: number };
          sent.push(parsed.seq);
        },
      },
      2
    );

    let resolveReplay!: (balls: BallRecord[]) => void;
    const replayPromise = session.runReplay(
      () =>
        new Promise<BallRecord[]>((resolve) => {
          resolveReplay = resolve;
        })
    );

    // Live balls arrive WHILE the DB query is still in flight (including dup seq 4).
    session.pushLive(serializeBallEvent(makeBall(4)), 4);
    session.pushLive(serializeBallEvent(makeBall(5)), 5);
    session.pushLive(serializeBallEvent(makeBall(6)), 6);

    // DB returns out-of-order missed balls (3, 4) after since=2.
    resolveReplay([makeBall(4), makeBall(3)]);
    await replayPromise;

    // Live ball 5 duplicated later must be ignored; 7 goes through.
    session.pushLive(serializeBallEvent(makeBall(5)), 5);
    session.pushLive(serializeBallEvent(makeBall(7)), 7);

    expect(sent).toEqual([3, 4, 5, 6, 7]);
    expect(session.getLastSentSeq()).toBe(7);
  });

  it('closes replay error upward instead of silently flushing past a gap', async () => {
    const sent: string[] = [];
    const session = new ReplaySession(
      {
        isOpen: () => true,
        send: (raw) => sent.push(raw),
      },
      0
    );

    session.pushLive(serializeBallEvent(makeBall(5)), 5);
    await expect(
      session.runReplay(async () => {
        throw new Error('DB down');
      })
    ).rejects.toThrow('DB down');
    expect(sent).toHaveLength(0);
  });
});

describe('WebSocket hub end-to-end', () => {
  let server: http.Server | null = null;
  let hub: RealtimeHub | null = null;

  afterEach(async () => {
    if (hub) {
      await hub.close();
      hub = null;
    }
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
  });

  it('replays missed balls on connect and broadcasts subsequent live balls without gaps', async () => {
    server = http.createServer();
    hub = attachRealtimeHub(server, {
      fetchMissedBalls: async (_matchId, since) => {
        return [makeBall(1), makeBall(2), makeBall(3)].filter((b) => b.seq > since);
      },
      heartbeatMs: 60_000,
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };

    const received: number[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=demo&since=1`);

    await new Promise<void>((resolve, reject) => {
      const onReplay = (data: WebSocket.RawData) => {
        const msg = JSON.parse(data.toString()) as { type: string; seq: number };
        expect(msg.type).toBe('ball');
        received.push(msg.seq);
        if (received.length === 2) {
          ws.off('message', onReplay);
          resolve();
        }
      };
      ws.on('message', onReplay);
      ws.on('error', reject);
    });

    expect(received).toEqual([2, 3]);

    // Broadcast ball 4 live
    const gotLive = new Promise<void>((resolve) => {
      ws.once('message', (data) => {
        const msg = JSON.parse(data.toString()) as { type: string; seq: number };
        received.push(msg.seq);
        resolve();
      });
    });

    await hub.publishBall('demo', makeBall(4));
    await gotLive;

    expect(received).toEqual([2, 3, 4]);
    expect(hub.getMetrics().connectedClients).toBe(1);
    expect(hub.getMetrics().broadcastCount).toBe(1);

    ws.close();
    await new Promise<void>((resolve) => ws.on('close', () => resolve()));
  });

  it('rejects invalid query params with close code 1008', async () => {
    server = http.createServer();
    hub = attachRealtimeHub(server, {
      fetchMissedBalls: async () => [],
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };

    const ws = new WebSocket(`ws://127.0.0.1:${addr.port}/ws?matchId=demo&since=-2`);
    const closeCode = await new Promise<number>((resolve) => {
      ws.on('close', (code) => resolve(code));
    });
    expect(closeCode).toBe(1008);
  });
});
