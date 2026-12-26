import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { BallRecord } from '../../src/engine/script.js';
import { attachRealtimeHub, type RealtimeHub } from '../../src/realtime/hub.js';
import { setPubSubAdapter, type PubSubAdapter, type PubSubHandler } from '../../src/realtime/pubsub.js';
import { acquireRedisLock, hasRedisConfig, RedisPubSubAdapter } from '../../src/realtime/redis.js';
import { config } from '../../src/config.js';

function makeBall(seq: number): BallRecord {
  return {
    matchId: 'demo',
    cycle: 1,
    seq,
    innings: 1,
    over: 1,
    ballInOver: seq,
    striker: 'Rohan Kulkarni',
    nonStriker: 'Devansh Nair',
    bowler: 'Deepak Negi',
    runsOffBat: 4,
    extrasType: null,
    extrasRuns: 0,
    wicketType: null,
    dismissedPlayer: null,
    legal: true,
    eventKey: `scale-${seq}`,
    ts: new Date().toISOString(),
  };
}

class SharedBusMock implements PubSubAdapter {
  private channels = new Map<string, Set<PubSubHandler>>();

  async publish(channel: string, message: string): Promise<void> {
    for (const fn of this.channels.get(channel) ?? []) {
      fn(channel, message);
    }
  }

  subscribe(channel: string, handler: PubSubHandler): () => void {
    let set = this.channels.get(channel);
    if (!set) {
      set = new Set();
      this.channels.set(channel, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  async close(): Promise<void> {
    this.channels.clear();
  }
}

describe('Two-instance WebSocket scaling via shared Pub/Sub', () => {
  let serverA: http.Server | null = null;
  let serverB: http.Server | null = null;
  let hubA: RealtimeHub | null = null;
  let hubB: RealtimeHub | null = null;

  afterEach(async () => {
    if (hubA) await hubA.close();
    if (hubB) await hubB.close();
    if (serverA) await new Promise<void>((r) => serverA!.close(() => r()));
    if (serverB) await new Promise<void>((r) => serverB!.close(() => r()));
    hubA = null;
    hubB = null;
    serverA = null;
    serverB = null;
  });

  it('delivers a ball published on Instance A to clients on both Instance A and Instance B', async () => {
    const bus = new SharedBusMock();
    setPubSubAdapter(bus);

    serverA = http.createServer();
    serverB = http.createServer();
    hubA = attachRealtimeHub(serverA, { fetchMissedBalls: async () => [], heartbeatMs: 60_000 });
    hubB = attachRealtimeHub(serverB, { fetchMissedBalls: async () => [], heartbeatMs: 60_000 });

    await Promise.all([
      new Promise<void>((r) => serverA!.listen(0, '127.0.0.1', r)),
      new Promise<void>((r) => serverB!.listen(0, '127.0.0.1', r)),
    ]);

    const portA = (serverA.address() as { port: number }).port;
    const portB = (serverB.address() as { port: number }).port;

    const clientA = new WebSocket(`ws://127.0.0.1:${portA}/ws?matchId=demo&since=0`);
    const clientB = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo&since=0`);

    await Promise.all([
      new Promise<void>((r) => clientA.on('open', r)),
      new Promise<void>((r) => clientB.on('open', r)),
    ]);

    const recvA = new Promise<number>((r) =>
      clientA.once('message', (d) => r((JSON.parse(d.toString()) as { seq: number }).seq))
    );
    const recvB = new Promise<number>((r) =>
      clientB.once('message', (d) => r((JSON.parse(d.toString()) as { seq: number }).seq))
    );

    await hubA.publishBall('demo', makeBall(11));

    expect(await recvA).toBe(11);
    expect(await recvB).toBe(11);

    clientA.close();
    clientB.close();
  });
});

const redisSuite = hasRedisConfig() && process.env.RUN_REDIS_TESTS === '1' ? describe : describe.skip;

redisSuite('Redis Pub/Sub & distributed lock integration', () => {
  it('enforces distributed lock exclusivity and fans out across two RedisPubSubAdapters', async () => {
    const lockKey = `krikbuzz:test:lock:${Date.now()}`;
    expect(await acquireRedisLock(lockKey, 5000)).toBe(true);
    expect(await acquireRedisLock(lockKey, 5000)).toBe(false);

    const a = new RedisPubSubAdapter(config.REDIS_URL);
    const b = new RedisPubSubAdapter(config.REDIS_URL);
    const ch = `krikbuzz:test:ch:${Date.now()}`;
    const got = new Promise<string>((resolve) => {
      b.subscribe(ch, (_ch, msg) => resolve(msg));
    });
    // Wait for remote TLS Redis connection + SUBSCRIBE confirmation before publishing.
    await new Promise((r) => setTimeout(r, 1500));
    await a.publish(ch, 'ball-99');
    expect(await got).toBe('ball-99');
    await Promise.all([a.close(), b.close()]);
  });
});
