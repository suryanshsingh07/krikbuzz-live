import type { NextFunction, Request, Response } from 'express';
import { AppError } from './error.js';

export interface SlidingWindowOptions {
  windowMs: number;
  maxRequests: number;
  keyFn?: (req: Request) => string;
  message?: string;
}

/**
 * Simple in-memory sliding-window limiter.
 * Stores request timestamps per key and drops entries outside the active window.
 * In Phase 8, a Redis-backed store plugs into the same interface for multi-instance limits.
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;

  constructor(windowMs: number, maxRequests: number) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number; remaining: number } {
    const cutoff = now - this.windowMs;
    const prev = this.hits.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= this.maxRequests) {
      this.hits.set(key, active);
      const oldest = active[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSec, remaining: 0 };
    }

    active.push(now);
    this.hits.set(key, active);
    return { allowed: true, retryAfterSec: 0, remaining: this.maxRequests - active.length };
  }

  clear(): void {
    this.hits.clear();
  }
}

export function createRateLimit(opts: SlidingWindowOptions) {
  const limiter = new SlidingWindowLimiter(opts.windowMs, opts.maxRequests);
  const keyFn =
    opts.keyFn ??
    ((req: Request) => {
      const userId = req.user?.id;
      return userId ? `user:${userId}` : `ip:${req.ip ?? 'unknown'}`;
    });

  return (req: Request, res: Response, next: NextFunction): void => {
    const result = limiter.check(keyFn(req));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSec));
      next(new AppError(429, opts.message ?? 'Too many requests', { code: 'RATE_LIMITED' }));
      return;
    }
    next();
  };
}
