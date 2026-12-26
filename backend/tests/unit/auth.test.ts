import { describe, expect, it } from 'vitest';
import { signToken, verifyToken } from '../../src/middleware/auth.js';
import { SlidingWindowLimiter } from '../../src/middleware/rateLimit.js';
import { hasRole } from '../../src/middleware/roles.js';
import { signupSchema } from '../../src/modules/auth/auth.schema.js';
import { hashPassword, verifyPassword } from '../../src/modules/auth/auth.service.js';

describe('Auth, roles, and rate limiter unit tests', () => {
  it('signupSchema strips role so clients cannot self-promote', () => {
    const parsed = signupSchema.parse({
      email: 'user@example.com',
      password: 'strongpassword',
      name: 'Aarav',
      role: 'admin',
    });
    expect(parsed).toEqual({
      email: 'user@example.com',
      password: 'strongpassword',
      name: 'Aarav',
    });
    expect('role' in parsed).toBe(false);
  });

  it('hashes and verifies passwords with bcrypt', async () => {
    const hash = await hashPassword('Cricket2026!');
    expect(hash).not.toBe('Cricket2026!');
    expect(await verifyPassword('Cricket2026!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass', hash)).toBe(false);
  });

  it('signs and verifies JWT tokens carrying role and subject', () => {
    const token = signToken({
      id: '11111111-1111-1111-1111-111111111111',
      email: 'fan@example.com',
      name: 'Fan One',
      role: 'fan',
    });
    const decoded = verifyToken(token);
    expect(decoded.sub).toBe('11111111-1111-1111-1111-111111111111');
    expect(decoded.role).toBe('fan');
    expect(decoded.exp).toBeDefined();
  });

  it('role hierarchy lets superadmin pass admin and superadmin checks', () => {
    expect(hasRole('fan', ['fan'])).toBe(true);
    expect(hasRole('fan', ['admin'])).toBe(false);
    expect(hasRole('admin', ['admin'])).toBe(true);
    expect(hasRole('admin', ['superadmin'])).toBe(false);
    expect(hasRole('superadmin', ['admin'])).toBe(true);
    expect(hasRole('superadmin', ['superadmin'])).toBe(true);
  });

  it('sliding window rate limiter blocks after max requests and resets after window', () => {
    const limiter = new SlidingWindowLimiter(10_000, 3);
    expect(limiter.check('u1', 1000).allowed).toBe(true);
    expect(limiter.check('u1', 2000).allowed).toBe(true);
    expect(limiter.check('u1', 3000).allowed).toBe(true);
    const blocked = limiter.check('u1', 4000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // Different key is unaffected
    expect(limiter.check('u2', 4000).allowed).toBe(true);

    // After first hit expires (1000 + 10000 = 11000)
    expect(limiter.check('u1', 11_001).allowed).toBe(true);
  });
});
