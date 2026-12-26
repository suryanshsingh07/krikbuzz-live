import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { moderateChatMessage } from '../../src/ai/moderation.js';
import { createApp } from '../../src/app.js';
import { hasDatabaseConfig } from '../../src/db/client.js';
import { signToken } from '../../src/middleware/auth.js';

describe('Chat API contract (auth, moderation, rate limit)', () => {
  const app = createApp();

  it('POST /api/matches/demo/chat returns 401 without token', async () => {
    const res = await request(app).post('/api/matches/demo/chat').send({ text: 'Hello' });
    expect(res.status).toBe(401);
  });

  it('moderateChatMessage blocks abusive text with allowed=false even without LLM', async () => {
    const blocked = await moderateChatMessage('what a chutiya shot');
    expect(blocked.allowed).toBe(false);
    const clean = await moderateChatMessage('Huge six over mid-wicket!');
    expect(clean.allowed).toBe(true);
  });

  it('validates text, blocks abusive chat (422), and enforces 5/10s rate limit (429)', async () => {
    if (hasDatabaseConfig()) {
      // When DATABASE_URL is set but Postgres isn't reachable, invalid token returns 401 cleanly.
      const unauth = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', 'Bearer invalid-token')
        .send({ text: 'Hi' });
      expect(unauth.status).toBe(401);
      return;
    }

    const token = signToken({
      id: '44444444-4444-4444-4444-444444444444',
      email: 'chatfan@example.com',
      name: 'Chat Fan',
      role: 'fan',
    });

    const empty = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: '   ' });
    expect(empty.status).toBe(400);

    // Messages 2..5 (abusive ones return 422 before hitting DB)
    for (let i = 0; i < 4; i++) {
      const abuse = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${token}`)
        .send({ text: 'total bullshit' });
      expect(abuse.status).toBe(422);
    }

    // 6th request within 10 seconds hits sliding-window rate limit (429).
    const limited = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Sixth message' });
    expect(limited.status).toBe(429);
  });
});
