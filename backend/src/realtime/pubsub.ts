export type PubSubHandler = (channel: string, message: string) => void;

export interface PubSubAdapter {
  publish(channel: string, message: string): Promise<void>;
  subscribe(channel: string, handler: PubSubHandler): () => void;
  close(): Promise<void>;
}

/**
 * In-process pub/sub adapter for single-instance mode.
 * Phase 8 swaps this implementation for Redis pub/sub without changing the hub.
 */
class LocalPubSub implements PubSubAdapter {
  private readonly channels = new Map<string, Set<PubSubHandler>>();

  async publish(channel: string, message: string): Promise<void> {
    const handlers = this.channels.get(channel);
    if (!handlers || handlers.size === 0) return;
    for (const handler of handlers) {
      handler(channel, message);
    }
  }

  subscribe(channel: string, handler: PubSubHandler): () => void {
    let handlers = this.channels.get(channel);
    if (!handlers) {
      handlers = new Set();
      this.channels.set(channel, handlers);
    }
    handlers.add(handler);
    return () => {
      handlers?.delete(handler);
      if (handlers && handlers.size === 0) {
        this.channels.delete(channel);
      }
    };
  }

  async close(): Promise<void> {
    this.channels.clear();
  }
}

let activeAdapter: PubSubAdapter = new LocalPubSub();

export function getPubSub(): PubSubAdapter {
  return activeAdapter;
}

export function setPubSubAdapter(adapter: PubSubAdapter): void {
  activeAdapter = adapter;
}

export function matchChannel(matchId: string): string {
  return `krikbuzz:match:${matchId}`;
}
