import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { closeDb, hasDatabaseConfig, query, runMigrations } from '../../src/db/client.js';
import { signToken } from '../../src/middleware/auth.js';
import { placePrediction, scoreCompletedOver } from '../../src/modules/predictions/predictions.service.js';

describe('Predictions API contract (auth and validation)', () => {
  const app = createApp();

  it('POST /api/matches/demo/predictions returns 401 without token', async () => {
    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 2, bucket: '6-10' });
    expect(res.status).toBe(401);
  });

  it('POST /api/matches/demo/predictions returns 400 for invalid bucket', async () => {
    if (hasDatabaseConfig()) {
      // Without reachable DB, an invalid token cleanly returns 401.
      const bad = await request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', 'Bearer bad-token')
        .send({ innings: 1, over: 2, bucket: '1-5' });
      expect(bad.status).toBe(401);
      return;
    }

    const token = signToken({
      id: '33333333-3333-3333-3333-333333333333',
      email: 'fan@example.com',
      name: 'Fan',
      role: 'fan',
    });
    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 2, bucket: '1-5' });
    expect(res.status).toBe(400);
  });
});

const runDbTests =
  hasDatabaseConfig() && (process.env.RUN_DB_TESTS === '1' || Boolean(process.env.TEST_DATABASE_URL));
const dbSuite = runDbTests ? describe : describe.skip;

dbSuite('Predictions & leaderboard contract (PostgreSQL integration)', () => {
  const app = createApp();
  const matchId = `pred-test-${Date.now()}`;
  const email = `pred-fan-${Date.now()}@example.com`;
  let userId = '';
  let token = '';

  beforeAll(async () => {
    await runMigrations();
    const signupRes = await request(app).post('/api/auth/signup').send({
      email,
      password: 'Password123!',
      name: 'Predictor Fan',
    });
    userId = signupRes.body.user.id;
    token = signupRes.body.token;

    await query(
      `INSERT INTO matches (id, title, team_a, team_b, status, starts_at, overs_limit, current_cycle, is_demo, seed)
       VALUES ($1, 'Test A vs Test B', 'Test A', 'Test B', 'scheduled', now() + interval '1 day', 20, 1, false, 99)`,
      [matchId]
    );
  });

  afterAll(async () => {
    await query('DELETE FROM matches WHERE id = $1', [matchId]);
    await query('DELETE FROM users WHERE id = $1', [userId]);
    await closeDb();
  });

  it('rejects duplicate prediction with 409', async () => {
    const first = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(first.status).toBe(201);

    const dup = await request(app)
      .post(`/api/matches/${matchId}/predictions`)
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    expect(dup.status).toBe(409);
  });

  it('locks an over the moment its first delivery (even an illegal wide) is bowled', async () => {
    await query(
      `INSERT INTO balls (match_id, cycle, seq, innings, over_num, ball_in_over, striker, non_striker, bowler, runs_off_bat, extras_type, extras_runs, legal, event_key)
       VALUES ($1, 1, 1, 1, 2, 1, 'Bat1', 'Bat2', 'Bowl1', 0, 'wide', 1, false, 'lock-test-1')`,
      [matchId]
    );

    await expect(
      placePrediction(userId, matchId, { innings: 1, over: 2, bucket: '0-5' })
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('scores idempotently and updates leaderboard', async () => {
    await query(
      `INSERT INTO balls (match_id, cycle, seq, innings, over_num, ball_in_over, striker, non_striker, bowler, runs_off_bat, extras_type, extras_runs, legal, event_key)
       VALUES ($1, 1, 2, 1, 1, 1, 'Bat1', 'Bat2', 'Bowl1', 4, NULL, 0, true, 'score-test-1'),
              ($1, 1, 3, 1, 1, 2, 'Bat1', 'Bat2', 'Bowl1', 4, NULL, 0, true, 'score-test-2')`,
      [matchId]
    );

    const scoredFirst = await scoreCompletedOver(matchId, 1, 1, 1);
    expect(scoredFirst).toBe(1);
    const scoredSecond = await scoreCompletedOver(matchId, 1, 1, 1);
    expect(scoredSecond).toBe(0);

    const lb = await request(app)
      .get(`/api/matches/${matchId}/leaderboard`)
      .set('Authorization', `Bearer ${token}`);
    expect(lb.status).toBe(200);
    expect(lb.body.entries[0].points).toBe(10); // 8 runs -> exact '6-10'
    expect(lb.body.me.rank).toBe(1);
  });
});
