import { Redis } from 'ioredis';
import { config } from '../config.js';
import type { PubSubAdapter, PubSubHandler } from './pubsub.js';

let commandClient: Redis | null = null;

export function hasRedisConfig(): boolean {
  return config.REDIS_URL.trim().length > 0;
}

function normalizeRedisUrl(raw: string): string {
  const trimmed = raw.trim();
  // Upstash requires TLS; upgrade redis:// -> rediss:// automatically to avoid ECONNRESET.
  if (trimmed.startsWith('redis://') && trimmed.includes('.upstash.io')) {
    return `rediss://${trimmed.slice('redis://'.length)}`;
  }
  return trimmed;
}

export function getRedisClient(): Redis | null {
  if (!hasRedisConfig()) return null;
  if (!commandClient) {
    commandClient = new Redis(normalizeRedisUrl(config.REDIS_URL), {
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      commandTimeout: 2000,
      enableReadyCheck: true,
      lazyConnect: true,
    });
    commandClient.on('error', (err) => {
      console.error('[redis] client error:', err.message);
    });
  }
  return commandClient;
}

/**
 * Distributed lock using Redis `SET key value PX ttlMs NX`.
 * Ensures only one backend instance runs the match simulator tick or starts a due match.
 */
export async function acquireRedisLock(key: string, ttlMs: number): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return true;
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const res = await client.set(key, `${process.pid}-${Date.now()}`, 'PX', ttlMs, 'NX');
    return res === 'OK';
  } catch (err) {
    console.error(`[redis] lock(${key}) error:`, (err as Error).message);
    return false;
  }
}

/**
 * Redis Pub/Sub adapter using dedicated publisher and subscriber connections.
 */
export class RedisPubSubAdapter implements PubSubAdapter {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly handlers = new Map<string, Set<PubSubHandler>>();
  private closed = false;

  constructor(redisUrl: string) {
    const normalized = normalizeRedisUrl(redisUrl);
    this.pub = new Redis(normalized, { maxRetriesPerRequest: 2, connectTimeout: 5000 });
    this.sub = new Redis(normalized, { maxRetriesPerRequest: 2, connectTimeout: 5000 });

    this.pub.on('error', (err) => console.error('[redis:pub] error:', err.message));
    this.sub.on('error', (err) => console.error('[redis:sub] error:', err.message));

    this.sub.on('message', (channel, message) => {
      const set = this.handlers.get(channel);
      if (!set) return;
      for (const fn of set) {
        fn(channel, message);
      }
    });
  }

  async publish(channel: string, message: string): Promise<void> {
    if (this.closed) return;
    await this.pub.publish(channel, message);
  }

  subscribe(channel: string, handler: PubSubHandler): () => void {
    let set = this.handlers.get(channel);
    const isFirst = !set;
    if (!set) {
      set = new Set();
      this.handlers.set(channel, set);
    }
    set.add(handler);

    if (isFirst && !this.closed) {
      void this.sub.subscribe(channel).catch((err) => {
        console.error(`[redis:sub] subscribe(${channel}) error:`, (err as Error).message);
      });
    }

    return () => {
      const current = this.handlers.get(channel);
      if (!current) return;
      current.delete(handler);
      if (current.size === 0) {
        this.handlers.delete(channel);
        if (!this.closed) {
          void this.sub.unsubscribe(channel).catch(() => undefined);
        }
      }
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    this.handlers.clear();
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

export async function closeRedisClient(): Promise<void> {
  if (commandClient) {
    await commandClient.quit().catch(() => undefined);
    commandClient = null;
  }
}
