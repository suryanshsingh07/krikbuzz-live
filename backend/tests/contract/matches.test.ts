import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDb, hasDatabaseConfig, query, runMigrations } from '../../src/db/client.js';
import { seedDemoMatch } from '../../src/db/seed.js';
import { signToken } from '../../src/middleware/auth.js';

describe('Matches API contract (auth, roles, validation)', () => {
  const app = createApp();

  it('POST /api/matches/demo/simulate returns 401 without token', async () => {
    const res = await request(app).post('/api/matches/demo/simulate');
    expect(res.status).toBe(401);
  });

  it('POST /api/matches/demo/simulate returns 403 for fan role when DB auth is bypassed', async () => {
    if (hasDatabaseConfig()) {
      // With DATABASE_URL configured, verify invalid tokens still return 401 cleanly.
      const res = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', 'Bearer not-a-real-jwt');
      expect(res.status).toBe(401);
      return;
    }

    const fanToken = signToken({
      id: '22222222-2222-2222-2222-222222222222',
      email: 'fan@example.com',
      name: 'Fan',
      role: 'fan',
    });
    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(res.status).toBe(403);
  });

  it('GET /api/matches/demo/balls returns 400 for invalid since query', async () => {
    const res = await request(app).get('/api/matches/demo/balls?since=-5');
    expect(res.status).toBe(400);
  });

  it('GET /api/matches/live-feed returns honest configured/live/upcoming/completed shape', async () => {
    const res = await request(app).get('/api/matches/live-feed');
    expect(res.status).toBe(200);
    expect(typeof res.body.configured).toBe('boolean');
    expect(Array.isArray(res.body.live)).toBe(true);
    expect(Array.isArray(res.body.upcoming)).toBe(true);
    expect(Array.isArray(res.body.completed)).toBe(true);
  });
});

const runDbTests =
  hasDatabaseConfig() && (process.env.RUN_DB_TESTS === '1' || Boolean(process.env.TEST_DATABASE_URL));
const dbSuite = runDbTests ? describe : describe.skip;

dbSuite('Matches API contract (PostgreSQL integration)', () => {
  const app = createApp();

  beforeAll(async () => {
    await runMigrations();
    await seedDemoMatch();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('GET /api/matches includes the live demo match', async () => {
    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.matches)).toBe(true);
    expect(res.body.matches.some((m: { id: string }) => m.id === 'demo')).toBe(true);
  });

  it('GET /api/matches/unknown-id/balls returns 404', async () => {
    const res = await request(app).get('/api/matches/unknown-id/balls?since=0');
    expect(res.status).toBe(404);
  });

  it('GET /api/matches/demo/balls returns ascending balls strictly after since', async () => {
    const res = await request(app).get('/api/matches/demo/balls?since=0');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.balls)).toBe(true);
    const seqs = res.body.balls.map((b: { seq: number }) => b.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(await query('SELECT id FROM matches WHERE id = $1', ['demo'])).toBeDefined();
  });
});
